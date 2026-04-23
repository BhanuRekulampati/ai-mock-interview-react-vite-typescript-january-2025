// Simple script to test Gemini API key
// Run with: npm run test:gemini

import { GoogleGenerativeAI } from "@google/generative-ai";
import { readFileSync } from "fs";

// Read .env file manually (since we don't have dotenv)
function getEnvVar(name) {
  try {
    const envFile = readFileSync(".env", "utf-8");
    const lines = envFile.split("\n");
    for (const line of lines) {
      if (line.startsWith(name + "=")) {
        return line.split("=")[1].trim();
      }
    }
  } catch (error) {
    console.error("Error reading .env file:", error.message);
  }
  return null;
}

const apiKey = getEnvVar("VITE_GEMINI_API_KEY");

if (!apiKey) {
  console.error("❌ Error: VITE_GEMINI_API_KEY not found in .env file");
  console.log("\n💡 Make sure your .env file contains:");
  console.log("   VITE_GEMINI_API_KEY=your_api_key_here");
  process.exit(1);
}

console.log(`🔑 Testing API key: ${apiKey.substring(0, 10)}...`);
console.log("");

const genAI = new GoogleGenerativeAI(apiKey);

// Models to test - using available models

// Update this section in your script
const modelsToTest = [
  "gemini-3-flash-preview",    // 2026 Latest (Recommended)
  "gemini-1.5-flash",          // Extremely Stable Production
  "gemini-1.5-pro",           // Better Reasoning, lower rate limits
  "gemini-2.0-flash",          // Previous generation
];

async function testModel(modelName) {
  try {
    console.log(`Testing model: ${modelName}...`);
    const model = genAI.getGenerativeModel({ model: modelName });
    
    const result = await model.generateContent("Say 'Hello' in one word");
    const response = await result.response;
    const text = response.text();
    
    console.log(`✅ SUCCESS with ${modelName}!`);
    console.log(`   Response: ${text}`);
    return { success: true, model: modelName, response: text };
  } catch (error) {
    const errorMsg = error.message || String(error);
    if (errorMsg.includes("404") || errorMsg.includes("not found")) {
      console.log(`❌ Model ${modelName} not found (404)`);
      return { success: false, model: modelName, error: "404 - Model not found" };
    } else if (errorMsg.includes("401") || errorMsg.includes("403")) {
      console.log(`❌ Authentication failed (401/403) - Invalid API key`);
      return { success: false, model: modelName, error: "Authentication failed" };
    } else {
      console.log(`❌ Error: ${errorMsg.substring(0, 100)}`);
      return { success: false, model: modelName, error: errorMsg };
    }
  }
}

async function testAllModels() {
  console.log("🧪 Testing Gemini API key with different models...\n");
  
  const results = [];
  
  for (const modelName of modelsToTest) {
    const result = await testModel(modelName);
    results.push(result);
    
    // If we found a working model, we can stop
    if (result.success) {
      console.log(`\n✅ Found working model: ${modelName}`);
      console.log(`\nYou can use this model in your application!`);
      break;
    }
    
    console.log(""); // Empty line between tests
  }
  
  // Summary
  console.log("\n" + "=".repeat(50));
  console.log("📊 Test Summary:");
  console.log("=".repeat(50));
  
  const successful = results.filter(r => r.success);
  const failed = results.filter(r => !r.success);
  
  if (successful.length > 0) {
    console.log(`✅ Working models: ${successful.length}`);
    successful.forEach(r => {
      console.log(`   - ${r.model}`);
    });
  } else {
    console.log("❌ No working models found!");
    console.log("\nPossible issues:");
    console.log("1. API key is invalid or expired");
    console.log("2. API key doesn't have access to Gemini models");
    console.log("3. Gemini API is not enabled for your Google account");
    console.log("\n💡 Solution:");
    console.log("   - Go to https://aistudio.google.com/apikey");
    console.log("   - Create a new API key");
    console.log("   - Make sure Gemini API is enabled");
  }
  
  if (failed.length > 0 && successful.length === 0) {
    console.log(`\n❌ Failed models: ${failed.length}`);
    const uniqueErrors = [...new Set(failed.map(r => r.error))];
    uniqueErrors.forEach(error => {
      console.log(`   - ${error}`);
    });
  }
}

// Run the test
testAllModels().catch(error => {
  console.error("Fatal error:", error);
  process.exit(1);
});
