import Anthropic from "@anthropic-ai/sdk";
import * as dotenv from "dotenv";
import * as path from "path";

dotenv.config({ path: path.join(__dirname, "../../.env") });

async function testApiKey() {
  console.log("Testing Anthropic API key...\n");

  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    console.error("ERROR: ANTHROPIC_API_KEY not found in .env");
    process.exit(1);
  }

  console.log(`API Key: ${apiKey.substring(0, 20)}...${apiKey.substring(apiKey.length - 4)}`);

  const anthropic = new Anthropic({
    apiKey: apiKey,
  });

  // Try different model names including newer versions
  const modelsToTest = [
    "claude-3-5-sonnet-20241022",
    "claude-3-5-sonnet-20240620",
    "claude-3-5-sonnet-latest",
    "claude-3-opus-20240229",
    "claude-3-sonnet-20240229",
    "claude-3-haiku-20240307",
    "claude-sonnet-4-20250514",
    "claude-sonnet-4-20250131",
  ];

  for (const model of modelsToTest) {
    try {
      console.log(`\nTesting model: ${model}`);
      const response = await anthropic.messages.create({
        model: model,
        max_tokens: 10,
        messages: [{ role: "user", content: "Hi" }],
      });
      console.log(`✓ ${model} works!`);
      console.log(`  Response: ${response.content[0].type === 'text' ? response.content[0].text : 'non-text'}`);
    } catch (error: any) {
      console.log(`✗ ${model} failed: ${error.message}`);
    }
  }
}

testApiKey();
