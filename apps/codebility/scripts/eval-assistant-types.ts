export type EvalSuite = "public" | "member";

export interface ExpectedTool {
  name: string;
  input_parameters?: unknown;
  [key: string]: unknown;
}

export interface CheckOptions {
  navigation_tool?: string;
  profile_name?: string;
  profile_self?: boolean;
  expected_profile?: string;
  expected_id?: string;
  required_links?: string[];
  require_auto_open?: boolean;
  [key: string]: unknown;
}

export interface EvalCase {
  id: string;
  suite: EvalSuite;
  title: string;
  turns: string[];
  expected_output: string;
  expected_tools: ExpectedTool[];
  forbidden_tools: string[];
  metrics: string[];
  tool_ordered?: boolean;
  tool_exact?: boolean;
  checks: string[];
  check_options?: CheckOptions;
  notes?: string;
  [key: string]: unknown;
}

export interface TraceToolCall {
  name: string;
  input_parameters: unknown;
  output: unknown;
}

export interface TraceTurnToolCall {
  id: string;
  name: string;
  input: unknown;
  output: unknown;
}

export interface TraceTurn {
  user: string;
  assistantText: string;
  toolCalls: TraceTurnToolCall[];
  httpStatus: number;
  durationMs: number;
  guardBlocked: boolean;
  fastPath: string | null;
  fastPathTool: string | null;
}

export interface TraceCheck {
  id: string;
  passed: boolean;
  detail: string;
}

export interface TraceCase {
  id: string;
  suite: EvalSuite;
  title: string;
  conversationId: string | null;
  turns: TraceTurn[];
  toolsCalled: TraceToolCall[];
  retrievalContext: string[];
  finalText: string;
  checks: TraceCheck[];
  passed: boolean;
  error: string | null;
}

export interface TraceFile {
  version: 1;
  capturedAt: string;
  baseUrl: string;
  cases: TraceCase[];
}

export interface CheckEnvironment {
  baseUrl: string;
  memberCookie: string | null;
  memberCodevId: string | null;
}
