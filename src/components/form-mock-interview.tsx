import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { FormProvider, useForm } from "react-hook-form";

import { Interview } from "@/types";

import { CustomBreadCrumb } from "./custom-bread-crumb";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@clerk/clerk-react";
import { toast } from "sonner";
import { Headings } from "./headings";
import { Button } from "./ui/button";
import { Loader, Trash2 } from "lucide-react";
import { Separator } from "./ui/separator";
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "./ui/form";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { chatSession } from "@/scripts";
import { extractTextFromPdf } from "@/lib/pdf";
import {
  addDoc,
  collection,
  doc,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/config/firebase.config";

interface FormMockInterviewProps {
  initialData: Interview | null;
}

const formSchema = z.object({
  position: z
    .string()
    .min(1, "Position is required")
    .max(100, "Position must be 100 characters or less"),
  description: z.string().min(10, "Description is required"),
  experience: z.coerce.number().min(0, "Experience cannot be empty or negative"),
  techStack: z
    .string()
    .min(1, "Tech stack must be at least a character")
    .max(1000, "Tech stack is too long"),
  // This will hold extracted text from the uploaded PDF
  resumeText: z
    .string()
    .min(50, "Please upload a resume in PDF format so we can generate questions.")
    .max(20000, "Extracted resume text is too long."),
});

type FormData = z.infer<typeof formSchema>;

export const FormMockInterview = ({ initialData }: FormMockInterviewProps) => {
  const form = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues:
      initialData
        ? {
            position: initialData.position,
            description: initialData.description,
            experience: initialData.experience,
            techStack: initialData.techStack,
            resumeText: initialData.resume || "",
          }
        : {
            position: "",
            description: "",
            experience: 0,
            techStack: "",
            resumeText: "",
          },
  });

  const { isSubmitting } = form.formState;
  const [loading, setLoading] = useState(false);
  const [isParsingPdf, setIsParsingPdf] = useState(false);
  const [pdfFileName, setPdfFileName] = useState<string | null>(null);
  const navigate = useNavigate();
  const { userId } = useAuth();

  const title = initialData
    ? initialData.position
    : "Create a new mock interview";

  const breadCrumpPage = initialData ? initialData?.position : "Create";
  const actions = initialData ? "Save Changes" : "Create";
  const toastMessage = initialData
    ? { title: "Updated..!", description: "Changes saved successfully..." }
    : { title: "Created..!", description: "New Mock Interview created..." };

  const cleanAiResponse = (responseText: string) => {
    // Step 1: Trim any surrounding whitespace
    let cleanText = responseText.trim();

    // Step 2: Remove markdown code blocks if present
    cleanText = cleanText.replace(/```json\s*/g, "");
    cleanText = cleanText.replace(/```\s*/g, "");
    cleanText = cleanText.replace(/`/g, "");

    // Step 3: Extract a JSON array by capturing text between square brackets
    const jsonArrayMatch = cleanText.match(/\[[\s\S]*\]/);
    if (jsonArrayMatch) {
      cleanText = jsonArrayMatch[0];
    } else {
      throw new Error("No JSON array found in response");
    }

    // Step 4: Fix common JSON issues
    // Fix trailing commas
    cleanText = cleanText.replace(/,(\s*[}\]])/g, "$1");
    
    // Fix unescaped newlines and control characters in string values
    // This regex matches string values and escapes newlines/tabs within them
    let inString = false;
    let escaped = false;
    let fixedText = "";
    
    for (let i = 0; i < cleanText.length; i++) {
      const char = cleanText[i];
      const prevChar = i > 0 ? cleanText[i - 1] : "";
      
      if (prevChar === "\\") {
        escaped = !escaped;
      } else {
        escaped = false;
      }
      
      if (char === '"' && !escaped) {
        inString = !inString;
        fixedText += char;
      } else if (inString && (char === "\n" || char === "\r" || char === "\t")) {
        // Escape newlines, carriage returns, and tabs within strings
        if (char === "\n") fixedText += "\\n";
        else if (char === "\r") fixedText += "\\r";
        else if (char === "\t") fixedText += "\\t";
      } else {
        fixedText += char;
      }
    }
    
    cleanText = fixedText;

    // Step 5: Try to parse the JSON
    try {
      return JSON.parse(cleanText);
    } catch (error) {
      // If parsing fails, try to fix common issues
      try {
        // Try to fix unterminated strings by finding and closing them
        let fixedText = cleanText;
        
        // Count quotes to find unbalanced ones
        const quoteCount = (fixedText.match(/"/g) || []).length;
        if (quoteCount % 2 !== 0) {
          // Odd number of quotes - try to find and fix the issue
          // Find the last unclosed quote and close it
          const lastQuoteIndex = fixedText.lastIndexOf('"');
          if (lastQuoteIndex > 0) {
            // Check if it's inside a string value
            const afterQuote = fixedText.substring(lastQuoteIndex + 1);
            
            // If after the quote there's no closing quote before comma/brace, add one
            if (!afterQuote.match(/^[,\]\}]/)) {
              // Try to find where the string should end
              const nextComma = afterQuote.indexOf(',');
              const nextBrace = afterQuote.indexOf('}');
              const nextBracket = afterQuote.indexOf(']');
              
              let insertIndex = lastQuoteIndex + 1;
              if (nextComma !== -1 && (nextBrace === -1 || nextComma < nextBrace) && (nextBracket === -1 || nextComma < nextBracket)) {
                insertIndex = lastQuoteIndex + 1 + nextComma;
              } else if (nextBrace !== -1 && (nextBracket === -1 || nextBrace < nextBracket)) {
                insertIndex = lastQuoteIndex + 1 + nextBrace;
              } else if (nextBracket !== -1) {
                insertIndex = lastQuoteIndex + 1 + nextBracket;
              }
              
              fixedText = fixedText.substring(0, insertIndex) + '"' + fixedText.substring(insertIndex);
            }
          }
        }
        
        return JSON.parse(fixedText);
      } catch (secondError) {
        // If still failing, try a more aggressive approach - extract just the array content
        console.error("JSON parsing error:", error);
        console.error("Response text (first 500 chars):", cleanText.substring(0, 500));
        
        // Try to extract valid JSON objects from the array
        const objects: any[] = [];
        const objectMatches = cleanText.match(/\{[^}]*\}/g);
        if (objectMatches) {
          for (const match of objectMatches) {
            try {
              const obj = JSON.parse(match);
              if (obj.question && obj.answer) {
                objects.push(obj);
              }
            } catch {
              // Skip invalid objects
            }
          }
        }
        
        if (objects.length > 0) {
          console.warn(`Extracted ${objects.length} valid objects from malformed JSON`);
          return objects;
        }
        
        throw new Error(`Invalid JSON format: ${(error as Error)?.message}. Please try again.`);
      }
    }
  };

  const inferTechStackFromResume = (text: string): string => {
    const keywords = [
      "React",
      "React.js",
      "TypeScript",
      "JavaScript",
      "Node.js",
      "Express",
      "Next.js",
      "Angular",
      "Vue",
      "HTML",
      "CSS",
      "Tailwind",
      "Redux",
      "Zustand",
      "MongoDB",
      "PostgreSQL",
      "MySQL",
      "Firebase",
      "AWS",
      "Azure",
      "Docker",
      "Kubernetes",
      "Python",
      "Django",
      "Flask",
      "Java",
      "Spring",
    ];

    const lower = text.toLowerCase();
    const found = new Set<string>();

    for (const kw of keywords) {
      if (lower.includes(kw.toLowerCase())) {
        found.add(kw);
      }
    }

    return Array.from(found).join(", ");
  };

  const handlePdfChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      toast.error("Invalid file type", {
        description: "Please upload a PDF resume file.",
      });
      return;
    }

    try {
      setIsParsingPdf(true);
      setPdfFileName(file.name);

      const text = await extractTextFromPdf(file);

      if (!text || text.length < 50) {
        throw new Error(
          "Could not extract enough text from the PDF. Please check that your resume is text-based (not just images)."
        );
      }

      form.setValue("resumeText", text, { shouldValidate: true });

      // Infer tech stack from resume text and pre-fill the field
      const inferredStack = inferTechStackFromResume(text);
      if (inferredStack) {
        form.setValue("techStack", inferredStack, { shouldValidate: true });
      }

      toast("Resume uploaded", {
        description:
          "We extracted the text from your PDF and will use it to generate questions.",
      });
    } catch (error) {
      console.error("PDF parse error:", error);
      toast.error("Failed to read resume", {
        description:
          error instanceof Error
            ? error.message
            : "Could not read the PDF. Please try another file.",
      });
    } finally {
      setIsParsingPdf(false);
    }
  };

  const generateAiResponse = async (data: FormData) => {
    try {
      const prompt = `
        You are an expert technical interviewer.
        Analyze the candidate's resume below and generate a valid JSON array with exactly 5 technical interview questions and answers that are tailored to their background.

        Requirements:
        - Return ONLY valid JSON, no markdown, no code blocks, no explanations
        - Each object must have "question" and "answer" fields
        - All strings must be properly escaped (use \\n for newlines, escape quotes with \\")
        - No trailing commas
        - Valid JSON format only

        Job Information:
        - Position: ${data?.position}
        - Description: ${data?.description}
        - Experience: ${data?.experience} years
        - Tech Stack: ${data?.techStack}
        - Resume (RAW TEXT extracted from uploaded PDF, primary source of truth for questions):
        """
        ${data?.resumeText}
        """

        Format:
        [
          {"question": "Question 1", "answer": "Answer 1"},
          {"question": "Question 2", "answer": "Answer 2"},
          {"question": "Question 3", "answer": "Answer 3"},
          {"question": "Question 4", "answer": "Answer 4"},
          {"question": "Question 5", "answer": "Answer 5"}
        ]

        Generate questions based primarily on the candidate's resume. Focus on:
        - Their actual experience, projects, and responsibilities
        - The technologies, tools, and frameworks mentioned in the resume
        - Depth of knowledge, best practices, and real-world problem-solving

        Return ONLY the JSON array, nothing else.
        `;

      const aiResult = await chatSession.sendMessage(prompt);
      const responseText = aiResult.response.text();
      
      if (!responseText) {
        throw new Error("Empty response from AI. Please try again.");
      }

      const cleanedResponse = cleanAiResponse(responseText);
      return cleanedResponse;
    } catch (error) {
      if (error instanceof Error) {
        throw error;
      }
      throw new Error("Failed to generate AI response. Please check your API key and try again.");
    }
  };

  const onSubmit = async (data: FormData) => {
    try {
      setLoading(true);

      // Generate AI response
      let aiResult;
      try {
        aiResult = await generateAiResponse(data);
      } catch (error) {
        console.error("AI Generation Error:", error);
        toast.error("AI Generation Failed", {
          description: error instanceof Error ? error.message : "Failed to generate interview questions. Please check your Gemini API key and try again.",
        });
        setLoading(false);
        return;
      }

      if (initialData) {
        // update
        try {
          await updateDoc(doc(db, "interviews", initialData?.id), {
            position: data.position,
            description: data.description,
            experience: data.experience,
            techStack: data.techStack,
            resume: data.resumeText,
            questions: aiResult,
            updatedAt: serverTimestamp(),
          });
          toast(toastMessage.title, { description: toastMessage.description });
          navigate("/generate", { replace: true });
        } catch (error) {
          console.error("Firebase Update Error:", error);
          toast.error("Update Failed", {
            description: error instanceof Error ? error.message : "Failed to update interview. Please try again.",
          });
        }
      } else {
        // create a new mock interview
        if (!userId) {
          toast.error("Authentication Error", {
            description: "You must be logged in to create an interview.",
          });
          setLoading(false);
          return;
        }

        try {
          await addDoc(collection(db, "interviews"), {
            position: data.position,
            description: data.description,
            experience: data.experience,
            techStack: data.techStack,
            resume: data.resumeText,
            userId,
            questions: aiResult,
            createdAt: serverTimestamp(),
          });

          toast(toastMessage.title, { description: toastMessage.description });
          navigate("/generate", { replace: true });
        } catch (error) {
          console.error("Firebase Create Error:", error);
          toast.error("Create Failed", {
            description: error instanceof Error ? error.message : "Failed to create interview. Please check your Firebase configuration and try again.",
          });
        }
      }
    } catch (error) {
      console.error("Unexpected Error:", error);
      toast.error("Error", {
        description: error instanceof Error ? error.message : "Something went wrong. Please try again later",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialData) {
      form.reset({
        position: initialData.position,
        description: initialData.description,
        experience: initialData.experience,
        techStack: initialData.techStack,
        resumeText: initialData.resume || "",
      });
    }
  }, [initialData, form]);

  return (
    <div className="w-full flex-col space-y-4">
      <CustomBreadCrumb
        breadCrumbPage={breadCrumpPage}
        breadCrumpItems={[{ label: "Mock Interviews", link: "/generate" }]}
      />

      <div className="mt-4 flex items-center justify-between w-full">
        <Headings title={title} isSubHeading />

        {initialData && (
          <Button size={"icon"} variant={"ghost"}>
            <Trash2 className="min-w-4 min-h-4 text-red-500" />
          </Button>
        )}
      </div>

      <Separator className="my-4" />

      <div className="my-6"></div>

      <FormProvider {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="w-full p-8 rounded-lg flex-col flex items-start justify-start gap-6 shadow-md "
        >
          <FormItem className="w-full space-y-2">
            <div className="w-full flex items-center justify-between">
              <FormLabel>Upload Resume (PDF)</FormLabel>
              <FormMessage className="text-sm" />
            </div>
            <FormControl>
              <Input
                type="file"
                accept="application/pdf"
                disabled={loading || isParsingPdf}
                onChange={handlePdfChange}
              />
            </FormControl>
            {pdfFileName && (
              <p className="text-xs text-muted-foreground mt-1">
                Selected file: {pdfFileName}
              </p>
            )}
            {isParsingPdf && (
              <p className="text-xs text-muted-foreground mt-1">
                Reading resume PDF...
              </p>
            )}
            {/* hidden field to bind extracted text into the form */}
            <FormField
              control={form.control}
              name="resumeText"
              render={({ field }) => (
                <input type="hidden" {...field} value={field.value || ""} />
              )}
            />
          </FormItem>

          <FormField
            control={form.control}
            name="position"
            render={({ field }) => (
              <FormItem className="w-full space-y-4">
                <div className="w-full flex items-center justify-between">
                  <FormLabel>Job Role / Job Position</FormLabel>
                  <FormMessage className="text-sm" />
                </div>
                <FormControl>
                  <Input
                    className="h-12"
                    disabled={loading}
                    placeholder="eg:- Full Stack Developer"
                    {...field}
                    value={field.value || ""}
                  />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem className="w-full space-y-4">
                <div className="w-full flex items-center justify-between">
                  <FormLabel>Job Description</FormLabel>
                  <FormMessage className="text-sm" />
                </div>
                <FormControl>
                  <Textarea
                    className="h-12"
                    disabled={loading}
                    placeholder="eg:- describle your job role"
                    {...field}
                    value={field.value || ""}
                  />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="experience"
            render={({ field }) => (
              <FormItem className="w-full space-y-4">
                <div className="w-full flex items-center justify-between">
                  <FormLabel>Years of Experience</FormLabel>
                  <FormMessage className="text-sm" />
                </div>
                <FormControl>
                  <Input
                    type="number"
                    className="h-12"
                    disabled={loading}
                    placeholder="eg:- 5 Years"
                    {...field}
                    value={field.value || ""}
                  />
                </FormControl>
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="techStack"
            render={({ field }) => (
              <FormItem className="w-full space-y-4">
                <div className="w-full flex items-center justify-between">
                  <FormLabel>Tech Stacks</FormLabel>
                  <FormMessage className="text-sm" />
                </div>
                <FormControl>
                  <Textarea
                    className="h-12"
                    disabled={loading}
                    placeholder="eg:- React, Typescript..."
                    {...field}
                    value={field.value || ""}
                  />
                </FormControl>
              </FormItem>
            )}
          />

          <div className="w-full flex items-center justify-end gap-6">
            <Button
              type="reset"
              size={"sm"}
              variant={"outline"}
              disabled={isSubmitting || loading}
            >
              Reset
            </Button>
            <Button
              type="submit"
              size={"sm"}
              disabled={isSubmitting || loading}
            >
              {loading ? (
                <Loader className="text-gray-50 animate-spin" />
              ) : (
                actions
              )}
            </Button>
          </div>
        </form>
      </FormProvider>
    </div>
  );
};
