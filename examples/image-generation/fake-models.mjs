// Stand-ins for provider calls, so the sample runs without provider keys or
// spend. Each returns a response shaped like a typical image API's, with
// fixed counts so the stored costs are exact.

/** A prompt rewrite with an OpenAI chat completion (billed in tokens). */
export async function rewritePrompt(prompt, requestId) {
  return {
    id: requestId,
    object: "chat.completion",
    model: "gpt-4.1",
    choices: [
      { message: { role: "assistant", content: `${prompt}, studio lighting` } },
    ],
    // 400 input and 60 output tokens.
    usage: { prompt_tokens: 400, completion_tokens: 60 },
  };
}

/**
 * An image generation call, billed per image at a size and quality tier.
 * `example-studio/image-1` is a made-up model: image APIs bill per image,
 * per megapixel or per second, not in tokens.
 */
export async function generateImages({ prompt, n, size, quality }, requestId) {
  return {
    id: requestId,
    model: "example-studio/image-1",
    created: 1_794_000_000,
    data: Array.from({ length: n }, (_, i) => ({
      url: `https://images.example.com/${requestId}/${i}.png`,
      revised_prompt: prompt,
    })),
    size,
    quality,
  };
}
