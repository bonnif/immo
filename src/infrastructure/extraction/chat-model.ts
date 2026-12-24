export interface ChatModel {
  /** Asks for a JSON object and returns the raw text of the answer. */
  completeJson(instructions: string, content: string): Promise<string>;
}
