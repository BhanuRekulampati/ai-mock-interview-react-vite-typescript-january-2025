import { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { TooltipButton } from "./tooltip-button";
import { Volume2, VolumeX, CheckCircle2, Flag, Loader2 } from "lucide-react";
import { RecordAnswer } from "./record-answer";
import { Badge } from "@/components/ui/badge";
import { useAuth } from "@clerk/clerk-react";
import { useNavigate, useParams } from "react-router-dom";
import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/config/firebase.config";
import { chatSession } from "@/scripts";
import { toast } from "sonner";

interface QuestionSectionProps {
  questions: { question: string; answer: string; difficulty?: string }[];
  position: string;
  description: string;
  experience: number;
  techStack: string;
  resume?: string;
}

export const QuestionSection = ({
  questions,
  position,
  description,
  experience,
  techStack,
  resume,
}: QuestionSectionProps) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isWebCam, setIsWebCam] = useState(false);
  const [questionList, setQuestionList] = useState(questions);
  const [activeTab, setActiveTab] = useState(questions[0]?.question || "");
  const [answeredQuestions, setAnsweredQuestions] = useState<Set<string>>(new Set());
  const [isGeneratingNext, setIsGeneratingNext] = useState(false);
  const { userId } = useAuth();
  const { interviewId } = useParams();
  const navigate = useNavigate();

  const [currentSpeech, setCurrentSpeech] =
    useState<SpeechSynthesisUtterance | null>(null);

  // Load already answered questions once on mount so we can resume progress
  useEffect(() => {
    const loadAnsweredQuestions = async () => {
      if (!userId || !interviewId) return;

      try {
        const userAnswerQuery = query(
          collection(db, "userAnswers"),
          where("userId", "==", userId),
          where("mockIdRef", "==", interviewId)
        );

        const querySnap = await getDocs(userAnswerQuery);
        const answered = new Set<string>();
        
        querySnap.forEach((doc) => {
          const data = doc.data();
          if (data.question) {
            answered.add(data.question);
          }
        });

        setAnsweredQuestions(answered);

        // Only auto-jump if there are already some answered questions.
        // If nothing is answered yet, stay on the first question.
        if (answered.size > 0) {
          const firstUnanswered = questionList.find(
            (q) => !answered.has(q.question)
          );
          if (firstUnanswered) {
            setActiveTab(firstUnanswered.question);
          }
        }
      } catch (error) {
        console.error("Error loading answered questions:", error);
      }
    };

    loadAnsweredQuestions();
    // Run only on initial mount for this interview/user
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, interviewId]);

  const getDifficultyForIndex = (index: number): string => {
    if (index < 2) return "Easy";
    if (index < 4) return "Medium";
    if (index < 7) return "Hard";
    return "Expert";
  };

  const generateNextQuestion = async () => {
    if (isGeneratingNext) return;

    try {
      setIsGeneratingNext(true);

      const nextIndex = questionList.length;
      const difficulty = getDifficultyForIndex(nextIndex);

      const prompt = `
        You are acting as a technical interviewer.
        Using the candidate's resume and job information below, generate ONE new interview question.

        Job Information:
        - Position: ${position}
        - Description: ${description}
        - Experience: ${experience} years
        - Tech Stack: ${techStack}
        - Resume (RAW TEXT, primary source of truth):
        """
        ${resume || ""}
        """

        Requirements:
        - Difficulty level: ${difficulty}
        - Focus on technologies, tools, and concepts that make sense for this candidate.
        - Return ONLY valid JSON (no markdown, no code fences, no prose).
        - JSON shape:
          {
            "question": "The interview question here",
            "answer": "An ideal, high-quality answer here",
            "difficulty": "${difficulty}"
          }
      `;

      const aiResult = await chatSession.sendMessage(prompt);
      const text = aiResult.response.text().trim();

      // Clean common formatting issues (markdown fences, extra text)
      let clean = text.replace(/```json\s*/gi, "").replace(/```/g, "").trim();

      let parsed: any;

      try {
        if (clean.startsWith("[")) {
          const arr = JSON.parse(clean);
          parsed = Array.isArray(arr) ? arr[0] : arr;
        } else {
          // Try to extract the first JSON object if there's extra text
          const match = clean.match(/\{[\s\S]*\}/);
          const jsonText = match ? match[0] : clean;
          parsed = JSON.parse(jsonText);
        }
      } catch (parseError) {
        console.error("Failed to parse AI question JSON:", parseError, clean);
        throw new Error("Could not understand AI-generated question format.");
      }

      if (!parsed?.question || !parsed?.answer) {
        throw new Error("AI did not return a valid question/answer pair.");
      }

      const newQuestion = {
        question: String(parsed.question),
        answer: String(parsed.answer),
        difficulty: String(parsed.difficulty || difficulty),
      };

      setQuestionList((prev) => [...prev, newQuestion]);
      setActiveTab(newQuestion.question);
    } catch (error) {
      console.error("Failed to generate next question:", error);
      toast.error("Could not generate next question", {
        description:
          "Using a fallback question instead. You can continue or end the interview.",
      });

      // Fallback question so the flow never gets stuck
      const nextIndex = questionList.length;
      const difficulty = getDifficultyForIndex(nextIndex);
      const fallbackQuestion = {
        question: `Describe a challenging ${
          techStack || "technical"
        } problem you solved recently and how you approached it.`,
        answer:
          "A strong answer should clearly explain the context, your responsibilities, the specific technologies you used, the steps you took to solve the problem, and the measurable impact of your solution.",
        difficulty,
      };

      setQuestionList((prev) => [...prev, fallbackQuestion]);
      setActiveTab(fallbackQuestion.question);
    } finally {
      setIsGeneratingNext(false);
    }
  };

  const handlePlayQuestion = (qst: string) => {
    if (isPlaying && currentSpeech) {
      // stop the speech if already playing
      window.speechSynthesis.cancel();
      setIsPlaying(false);
      setCurrentSpeech(null);
    } else {
      if ("speechSynthesis" in window) {
        const speech = new SpeechSynthesisUtterance(qst);
        window.speechSynthesis.speak(speech);
        setIsPlaying(true);
        setCurrentSpeech(speech);

        // handle the speech end
        speech.onend = () => {
          setIsPlaying(false);
          setCurrentSpeech(null);
        };
      }
    }
  };

  const handleQuestionAnswered = async (questionText: string) => {
    // Mark question as answered
    setAnsweredQuestions((prev) => new Set([...prev, questionText]));
    
    // Find current question index
    const currentIndex = questionList.findIndex((q) => q.question === activeTab);
    
    // Move to next question if exists, otherwise generate a new one
    if (currentIndex < questionList.length - 1) {
      const nextQuestion = questionList[currentIndex + 1];
      setActiveTab(nextQuestion.question);
    } else {
      await generateNextQuestion();
    }
  };

  const handleSkipQuestion = async () => {
    const currentIndex = questionList.findIndex((q) => q.question === activeTab);
    
    // Treat skipped question as "handled" for progress purposes
    setAnsweredQuestions((prev) => new Set([...prev, questionList[currentIndex]?.question]));
    
    // Move to next question if exists, otherwise generate a new one
    if (currentIndex < questionList.length - 1) {
      const nextQuestion = questionList[currentIndex + 1];
      setActiveTab(nextQuestion.question);
    } else {
      await generateNextQuestion();
    }
  };

  const currentIndex = questionList.findIndex((q) => q.question === activeTab);
  const currentDifficulty =
    questionList[currentIndex]?.difficulty || getDifficultyForIndex(currentIndex);
  const answeredCount = answeredQuestions.size;
  const askedCount = questionList.length;

  return (
    <div className="w-full min-h-96 border rounded-md p-4">
      {/* Progress & controls */}
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="secondary" className="text-sm">
            {answeredCount} answered
          </Badge>
          <Badge variant="outline" className="text-sm">
            {askedCount} questions asked
          </Badge>
          {currentDifficulty && (
            <Badge variant="default" className="text-sm">
              Difficulty: {currentDifficulty}
            </Badge>
          )}
          {isGeneratingNext && (
            <Badge variant="outline" className="text-xs flex items-center gap-1">
              <Loader2 className="w-3 h-3 animate-spin" />
              Generating next question...
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <TooltipButton
            content="End Interview"
            icon={<Flag className="min-w-4 min-h-4 text-red-500" />}
            onClick={() => {
              if (interviewId) {
                navigate(`/generate/feedback/${interviewId}`, { replace: true });
              }
            }}
            buttonVariant="outline"
            buttonClassName="border-red-300 hover:bg-red-50"
          />
        </div>
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="w-full space-y-12"
        orientation="vertical"
      >
        <TabsList className="bg-transparent w-full flex flex-wrap items-center justify-start gap-4">
          {questionList?.map((tab, i) => {
            const isAnswered = answeredQuestions.has(tab.question);
            return (
              <TabsTrigger
                className={cn(
                  "data-[state=active]:bg-emerald-200 data-[state=active]:shadow-md text-xs px-2",
                  isAnswered && "bg-green-100 border border-green-300"
                )}
                key={tab.question}
                value={tab.question}
              >
                <span className="flex items-center gap-1">
                  {isAnswered && <CheckCircle2 className="min-w-3 min-h-3 text-green-600" />}
                  {`Question #${i + 1}`}
                </span>
              </TabsTrigger>
            );
          })}
        </TabsList>

        {questionList?.map((tab, i) => (
          <TabsContent key={i} value={tab.question}>
            <p className="text-base text-left tracking-wide text-neutral-500">
              {tab.question}
            </p>

            <div className="w-full flex items-center justify-end">
              <TooltipButton
                content={isPlaying ? "Stop" : "Start"}
                icon={
                  isPlaying ? (
                    <VolumeX className="min-w-5 min-h-5 text-muted-foreground" />
                  ) : (
                    <Volume2 className="min-w-5 min-h-5 text-muted-foreground" />
                  )
                }
                onClick={() => handlePlayQuestion(tab.question)}
              />
            </div>

            <RecordAnswer
              question={tab}
              isWebCam={isWebCam}
              setIsWebCam={setIsWebCam}
              questionIndex={i}
              totalQuestions={questionList.length}
              onQuestionAnswered={() => handleQuestionAnswered(tab.question)}
              onSkipQuestion={handleSkipQuestion}
              isAnswered={answeredQuestions.has(tab.question)}
            />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
};
