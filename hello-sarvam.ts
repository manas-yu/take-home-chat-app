import { SarvamAIClient } from "sarvamai";

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("SARVAM_API_KEY is not set. Add it to .env and run: npm run hello");
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });

const response = await client.chat.completionsV2({
  model: process.env.SARVAM_MODEL ?? "deepseekv4.1-flash-1017",
  reasoning_effort: "low",
  max_tokens: 2000,
  messages: [{ role: "user", content: "Say hello in one short sentence." }],
});

console.log(response.choices[0].message.content);
