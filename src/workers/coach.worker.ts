/// <reference lib="webworker" />
// Runs the AI interviewer's language model off the main thread (WebLLM + WebGPU).
import { WebWorkerMLCEngineHandler } from "@mlc-ai/web-llm";

const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (message: MessageEvent) => handler.onmessage(message);
