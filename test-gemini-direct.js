// Test Gemini API directly with REST API to see available models
import { readFileSync } from "fs";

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
  console.error("❌ Error: VITE_GEMINI_API_KEY not found");
  process.exit(1);
}

console.log("🔍 Checking available models via REST API...\n");

// Try to list available models
async function listModels() {
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`
    );
    
    if (!response.ok) {
      const errorText = await response.text();
      console.log(`❌ Error ${response.status}: ${errorText}`);
      return;
    }
    
    const data = await response.json();
    
    if (data.models && data.models.length > 0) {
      console.log(`✅ Found ${data.models.length} available models:\n`);
      data.models.forEach((model) => {
        console.log(`   - ${model.name}`);
        if (model.supportedGenerationMethods) {
          console.log(`     Methods: ${model.supportedGenerationMethods.join(", ")}`);
        }
      });
      
      // Find models that support generateContent
      const generateContentModels = data.models.filter((model) =>
        model.supportedGenerationMethods?.includes("generateContent")
      );
      
      if (generateContentModels.length > 0) {
        console.log(`\n✅ Models that support generateContent:`);
        generateContentModels.forEach((model) => {
          const shortName = model.name.replace("models/", "");
          console.log(`   - ${shortName} (full: ${model.name})`);
        });
      }
    } else {
      console.log("❌ No models found in response");
      console.log("Response:", JSON.stringify(data, null, 2));
    }
  } catch (error) {
    console.error("❌ Error fetching models:", error.message);
  }
}

// Also try a simple generateContent test
async function testSimpleGeneration() {
  console.log("\n🧪 Testing simple generation with different endpoints...\n");
  
  const endpoints = [
    "v1beta",
    "v1",
  ];
  
  const modelNames = [
    "gemini-pro",
    "gemini-1.5-pro",
    "gemini-1.5-flash",
  ];
  
  for (const endpoint of endpoints) {
    for (const modelName of modelNames) {
      try {
        const url = `https://generativelanguage.googleapis.com/${endpoint}/models/${modelName}:generateContent?key=${apiKey}`;
        
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [{
              parts: [{
                text: "Say hello"
              }]
            }]
          }),
        });
        
        if (response.ok) {
          const data = await response.json();
          console.log(`✅ SUCCESS with ${endpoint}/${modelName}!`);
          if (data.candidates && data.candidates[0]?.content?.parts) {
            console.log(`   Response: ${data.candidates[0].content.parts[0].text}`);
          }
          return { success: true, endpoint, model: modelName };
        } else {
          const errorText = await response.text();
          if (errorText.includes("404")) {
            // Model not found, try next
            continue;
          } else {
            console.log(`❌ ${endpoint}/${modelName}: ${response.status} - ${errorText.substring(0, 100)}`);
          }
        }
      } catch (error) {
        // Continue to next
        continue;
      }
    }
  }
  
  console.log("\n❌ No working endpoint/model combination found");
}

// Run tests
console.log("=".repeat(60));
await listModels();
console.log("\n" + "=".repeat(60));
await testSimpleGeneration();
