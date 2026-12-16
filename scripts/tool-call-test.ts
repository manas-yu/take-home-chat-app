// Checks that the model returns a tool call when given a dummy tool.
import { SarvamAIClient } from "sarvamai";

const apiKey = process.env.SARVAM_API_KEY;
if (!apiKey) {
  console.error("SARVAM_API_KEY is not set. Add it to .env.");
  process.exit(1);
}
const model = process.env.SARVAM_MODEL ?? "deepseekv4.1-flash-1017";
const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });

const tools = [
  {
    type: "function",
    function: {
      name: "get_weather",
      description: "Get the current weather for a city.",
      parameters: {
        type: "object",
        properties: {
          city: { type: "string", description: "City name, e.g. Bengaluru" },
          unit: { type: "string", enum: ["celsius", "fahrenheit"] },
        },
        required: ["city"],
      },
    },
  },
];

const messages: any[] = [
  { role: "user", content: "What's the weather in Bengaluru right now, in celsius?" },
];

const ask = () =>
  client.chat.completionsV2({ model, reasoning_effort: "low", max_tokens: 2000, tools, messages });

// Round 1: the model should ask for the tool.
const response = await ask();

const choice = response.choices[0];
console.log("model:        ", model);
console.log("finish_reason:", choice.finish_reason);
console.log("tool_calls:   ", JSON.stringify(choice.message.tool_calls, null, 2));
console.log("content:      ", choice.message.content);
console.log("usage:        ", JSON.stringify(response.usage, null, 2));

if (!choice.message.tool_calls?.length) {
  console.error("FAIL: no tool call returned");
  process.exit(1);
}
console.log("PASS: model returned a tool call");

// Round 2: send a fake tool result back and get the final answer.
const call = choice.message.tool_calls[0];
const fakeResult = { city: "Bengaluru", temperature: 24, unit: "celsius", condition: "Partly cloudy", humidity: 68 };
messages.push({ role: "assistant", content: choice.message.content ?? "", tool_calls: choice.message.tool_calls });
messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(fakeResult) });

const final = await ask();
const finalChoice = final.choices[0];
console.log("\n--- round 2 (after tool result) ---");
console.log("tool result sent:", JSON.stringify(fakeResult));
console.log("finish_reason:   ", finalChoice.finish_reason);
console.log("final answer:    ", finalChoice.message.content);
console.log("usage:           ", JSON.stringify(final.usage, null, 2));
