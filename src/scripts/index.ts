import {
  GoogleGenerativeAI,
  HarmCategory,
  HarmBlockThreshold,
} from "@google/generative-ai";

const apiKey = import.meta.env.VITE_GEMINI_API_KEY!;
const genAI = new GoogleGenerativeAI(apiKey);

// Use generateContent directly instead of chat session for better compatibility
// The model will be created dynamically when needed

const generationConfig = {
  temperature: 1,
  topP: 0.95,
  topK: 40,
  maxOutputTokens: 8192,
  responseMimeType: "text/plain",
};

const safetySettings = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_MEDIUM_AND_ABOVE,
  },
];

// Export a function to generate content instead of using a shared chat session
export const generateContent = async (prompt: string) => {
  // Verify API key is present
  if (!apiKey || apiKey.includes("your_") || apiKey.includes("placeholder")) {
    throw new Error("Gemini API key is missing or invalid. Please check your .env file.");
  }

  // Try different model names - using available models from API
  const modelNames = [
    "gemini-2.5-flash",
    "models/gemini-2.5-flash",
    "gemini-flash-latest",
    "models/gemini-flash-latest",
    "gemini-2.0-flash",
    "models/gemini-2.0-flash",
    "gemini-pro-latest",
    "models/gemini-pro-latest",
    "gemini-2.5-pro",
    "models/gemini-2.5-pro",
  ];
  
  let lastError: any = null;
  
  for (const modelName of modelNames) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig,
        safetySettings,
      });
      
      const result = await model.generateContent(prompt);
      
      console.log(`Successfully using model: ${modelName}`);
      return result.response;
    } catch (error: any) {
      lastError = error;

      const msg = error?.message || "";

      // If this model doesn't work, try the next one
      if (
        msg.includes("404") ||
        msg.includes("not found") ||
        msg.includes("is not found")
      ) {
        console.warn(`Model ${modelName} not available, trying next...`);
        continue;
      }

      // Friendlier error for quota/429 issues
      if (msg.includes("429") || msg.toLowerCase().includes("quota")) {
        throw new Error(
          "Gemini API quota has been exceeded for this project. Please wait for your free daily limit to reset, or upgrade your Gemini plan / use a different API key."
        );
      }

      // For other errors (like API key issues), throw immediately
      throw error;
    }
  }
  
  // If all models failed, provide a helpful error message
  throw new Error(
    `No available Gemini models found. Please check your API key. ` +
    `Last error: ${lastError?.message || "Unknown error"}. ` +
    `Make sure your API key (${apiKey.substring(0, 10)}...) is valid and has access to Gemini models.`
  );
};

// For backward compatibility, create a chat-like interface
export const chatSession = {
  sendMessage: async (prompt: string) => {
    const response = await generateContent(prompt);
    return {
      response: {
        text: () => response.text(),
      },
    };
  },
};
