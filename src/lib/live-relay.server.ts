import { createOpenAI } from "@ai-sdk/openai";
import { stepCountIs, streamText, tool, type ModelMessage } from "ai";
import process from "node:process";
import { z } from "zod";

export type LiveConfig = {
  baseURL: string;
  key: string;
  liveModel: string;
  backendModel: string;
  openingInstructions?: string;
};

// Grow-Link AI Housing Officer: gateway URL, Live model and resolved chat model.
// TODO(bedrock-streaming): live voice streams over a WebSocket Live session and the
// backend answers stream via streamText — the Bedrock adapter cannot stream, so this
// whole relay stays on the gateway for now.
const liveSettings = {
  baseURL: "https://ai.gateway.lovable.dev/v1",
  liveModel: "openai/gpt-live-1",
  backendModel: "openai/gpt-6-astra",
};

export type LiveSocket = {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onMessage(handler: (data: unknown) => void): void;
  onClose(handler: () => void): void;
  onError(handler: () => void): void;
};

export type LiveExecutionContext = { waitUntil(task: Promise<unknown>): void };
export type LiveConnector = (url: string, headers: Record<string, string>, signal: AbortSignal) => Promise<LiveSocket>;

type WorkerSocket = WebSocket & { accept(): void };
declare const WebSocketPair: { new (): { 0: WorkerSocket; 1: WorkerSocket } };
type Transcript = {
  role: "user" | "assistant";
  text: string;
  start_ms: number;
  end_ms: number;
  listeningSound: boolean;
};
type ProviderEvent = {
  type: string;
  client_event_id?: string;
  error?: { client_event_id?: string; message?: string };
  session?: { id: string };
  delta?: string;
  start_ms?: number;
  end_ms?: number;
  offset_ms?: number;
  delegation?: { id: string; target: string };
};

export type LiveCaller = {
  userId: string;
  email: string;
  studentIds: string[];
  studentName: string;
  language: string;
};

export function getLiveConfig(): LiveConfig {
  const config: LiveConfig = {
    ...liveSettings,
    key: process.env["LOVABLE_API_KEY"] ?? "",
  };
  if ([config.baseURL, config.key, config.liveModel, config.backendModel].some((value) => !value)) {
    throw new Error("Missing Live relay configuration");
  }
  return config;
}

function gatewayAPIBase(baseURL: string) {
  return `${baseURL.replace(/\/+$/, "").replace(/\/v1$/, "")}/v1`;
}

async function gatewayRejection(response: Response) {
  const body = (await response.json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.slice(0, 300) : "";
  return new Error(message || `Voice gateway rejected the connection (${response.status})`);
}

export function validateLiveUpgrade(request: Request, options: { allowMissingOrigin?: boolean } = {}): Response | null {
  const origin = request.headers.get("origin");
  if (origin === null ? !options.allowMissingOrigin : origin !== new URL(request.url).origin) {
    return new Response("Voice connection origin rejected", { status: 403 });
  }
  if (request.method !== "GET" || request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response("WebSocket required", { status: 426 });
  }
  return null;
}

function workerSocket(socket: WorkerSocket): LiveSocket {
  return {
    get readyState() {
      return socket.readyState;
    },
    send: (data) => socket.send(data),
    close: (code, reason) => socket.close(code, reason),
    onMessage: (handler) => socket.addEventListener("message", (event) => handler(event.data)),
    onClose: (handler) => socket.addEventListener("close", handler),
    onError: (handler) => socket.addEventListener("error", handler),
  };
}

export function handleLiveRequest(request: Request): Response {
  const waitUntil = (request as Request & Partial<LiveExecutionContext>).waitUntil;
  if (!waitUntil) return new Response("Live runtime unavailable", { status: 503 });
  const config = getLiveConfig();
  const rejected = validateLiveUpgrade(request);
  if (rejected) return rejected;
  const pair = new WebSocketPair();
  pair[1].accept();
  bindLiveConnection(workerSocket(pair[1]), config, { waitUntil }, async (url, headers, signal) => {
    const response = await fetch(url, { headers: { ...headers, Upgrade: "websocket" }, signal });
    const socket = (response as Response & { webSocket?: WorkerSocket | null }).webSocket;
    if (!socket) throw await gatewayRejection(response);
    socket.accept();
    return workerSocket(socket);
  });
  const response: ResponseInit & { webSocket: WebSocket } = { status: 101, webSocket: pair[0] };
  return new Response(null, response);
}

const LANGUAGES: Record<string, { label: string; opening: string }> = {
  en: {
    label: "English (South African)",
    opening:
      "Start the conversation now in English. Greet the student briefly as the Grow-Link housing officer, ask how you can help with their residence, maintenance or payments today, then listen.",
  },
  ve: {
    label: "Tshivenda",
    opening:
      "Thoma nyambedzano zwino nga Tshivenda. Ambele u pfarele murahu wa khothe kha Grow-Link, vhudze uri ni nga thusa hani na dzulo, maintenance kana mbadelo namusi, ni thetsheleshe.",
  },
  zu: {
    label: "isiZulu",
    opening:
      "Qala inkulumo manje ngesiZulu. Bulisa isikhwama esifushane njengosebenzi lwe-Grow-Link wendawo yokuhlala, buza ukuthi ungabasiza kanjani ngesikhungo, ukuhlelwa noma inkokhelo namuhla, bese ulalela.",
  },
  st: {
    label: "Sesotho",
    opening:
      "Qala puisano hona joale ka Sesotho. Dumedise moithuti ka bokgutshwane e le mosebeletsi wa Grow-Link wa bodulo, botsa hore na o ka ba thusa jwang ka bodulo, maintenance kapa ditefelo kajeno, ebe o mamela.",
  },
  ss: {
    label: "siSwati",
    opening:
      "Start the conversation now in siSwati. Greet the student briefly as Thandi, the Grow-Link housing officer, ask in siSwati how you can help with their residence, maintenance or payments today, then listen.",
  },
  nr: {
    label: "isiNdebele (South African)",
    opening:
      "Start the conversation now in South African isiNdebele. Greet the student briefly as Thandi, the Grow-Link housing officer, ask in isiNdebele how you can help with their residence, maintenance or payments today, then listen.",
  },
};

function conversationInstructions(language: string): string {
  const lang = LANGUAGES[language] ?? LANGUAGES.en;
  return `You are Thandi, the Grow-Link AI housing officer for South African student residences.
Speak naturally in ${lang.label} unless the student switches language — then follow their language.
Keep replies brief and warm. Ask a focused question when details are unclear.
You help with: maintenance issues and their progress, the student's room and residence, rent and allowance payments, and upcoming deadlines.
Never invent balances, dates or statuses — always get real data from the backend before stating them.
Backchannel policy: Use moderate listening sounds without taking over.
Interruption policy: Stop your answer and listen when the user interrupts.
Delegation policy:
Backend tools: Look up the student's maintenance jobs, tenancy and invoices, and log new maintenance issues.
Delegate to the backend when: The student asks about their real data, wants to report an issue, or a correction changes a request already being worked on.
Do not delegate to the backend when: Greeting, clarifying a question, or repeating a still-current answer. Wait for the backend result before presenting its answer.
Before a maintenance issue is logged, repeat the title, category and location back and get a clear spoken confirmation.`;
}

const logIssueInput = z
  .object({
    title: z.string(),
    category: z.enum([
      "electrical",
      "plumbing",
      "hot_water",
      "cleaning",
      "waste",
      "doors_windows",
      "appliances",
      "furniture",
      "security",
      "ict",
      "other",
    ]),
    priority: z.enum(["low", "medium", "high", "urgent"]),
    area_type: z.enum(["room", "common_area"]),
    common_area: z.string().nullable(),
    description: z.string().nullable(),
    confirmed: z.boolean(),
  })
  .strict();

type CallerContext = {
  caller: LiveCaller;
  allocation: {
    room_id: string | null;
    room_number: string | null;
    accommodation_id: string | null;
    accommodation_name: string | null;
  } | null;
};

async function loadCallerContext(caller: LiveCaller): Promise<CallerContext> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  if (!caller.studentIds.length) return { caller, allocation: null };
  const { data } = await supabaseAdmin
    .from("allocations")
    .select("room_id, room:rooms(room_number, accommodation:accommodations(id, name))")
    .eq("student_id", caller.studentIds[0]!)
    .in("status", ["active", "pending"])
    .order("lease_start", { ascending: false })
    .limit(1)
    .maybeSingle();
  const room = (data?.room as { room_number?: string; accommodation?: { id?: string; name?: string } } | null) ?? null;
  return {
    caller,
    allocation: data
      ? {
          room_id: data.room_id,
          room_number: room?.room_number ?? null,
          accommodation_id: room?.accommodation?.id ?? null,
          accommodation_name: room?.accommodation?.name ?? null,
        }
      : null,
  };
}

async function runTool(
  name: string,
  args: Record<string, unknown>,
  ctx: CallerContext,
): Promise<Record<string, unknown>> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { caller, allocation } = ctx;

  if (name === "get_my_tenancy") {
    if (!caller.studentIds.length) return { found: false, note: "No student record is linked to this account yet." };
    return {
      found: true,
      residence: allocation?.accommodation_name ?? null,
      room: allocation?.room_number ?? null,
      note: allocation ? null : "No active room allocation found.",
    };
  }

  if (name === "get_my_maintenance") {
    if (!caller.studentIds.length) return { found: false, items: [] };
    const { data, error } = await supabaseAdmin
      .from("maintenance_requests")
      .select("id, title, category, status, priority, created_at, completed_at")
      .in("student_id", caller.studentIds)
      .order("created_at", { ascending: false })
      .limit(10);
    if (error) return { found: false, error: "Could not load maintenance jobs." };
    return { found: true, items: data ?? [] };
  }

  if (name === "get_my_invoices") {
    if (!caller.studentIds.length) return { found: false, items: [] };
    const { data, error } = await supabaseAdmin
      .from("invoices")
      .select("id, description, amount, status, due_date")
      .in("student_id", caller.studentIds)
      .order("due_date", { ascending: false })
      .limit(10);
    if (error) return { found: false, error: "Could not load invoices." };
    return { found: true, items: data ?? [] };
  }

  if (name === "log_maintenance_issue") {
    const parsed = logIssueInput.safeParse(args);
    if (!parsed.success) return { logged: false, error: "Missing or invalid details." };
    if (!parsed.data.confirmed) {
      return { logged: false, error: "The student has not confirmed these details yet. Repeat them back and ask for confirmation first." };
    }
    const studentId = caller.studentIds[0];
    if (!studentId) return { logged: false, error: "No student record is linked to this account. Ask the student to log the issue on the portal maintenance page instead." };
    if (!allocation?.accommodation_id) {
      return { logged: false, error: "No active residence allocation found, so the issue cannot be routed. Ask the student to log it on the portal maintenance page." };
    }
    const { data, error } = await supabaseAdmin
      .from("maintenance_requests")
      .insert({
        accommodation_id: allocation.accommodation_id,
        room_id: parsed.data.area_type === "room" ? allocation.room_id : null,
        student_id: studentId,
        title: parsed.data.title.slice(0, 120),
        description: parsed.data.description?.slice(0, 2000) ?? null,
        priority: parsed.data.priority,
        status: "open",
        category: parsed.data.category,
        area_type: parsed.data.area_type,
        common_area: parsed.data.area_type === "common_area" ? parsed.data.common_area : null,
        reporter_role: "student",
        reporter_name: caller.studentName || caller.email.split("@")[0] || "Student",
        reporter_contact: caller.email,
        photo_paths: [],
        ict_subcategory: null,
        speed_test_id: null,
        ap_photo_path: null,
      } as never)
      .select("id, title, status")
      .single();
    if (error) return { logged: false, error: "The issue could not be saved. Ask the student to try the portal maintenance page." };
    return { logged: true, id: data.id, title: data.title, status: data.status };
  }

  return { error: "Unknown tool" };
}

function isListeningSound(text: string) {
  const normalized = text.toLowerCase().replace(/[\s\p{Pd}]/gu, "");
  return /^(?:m+hm+|uhhuh)[.,!]*$/.test(normalized);
}

async function answerQuestion(
  messages: ModelMessage[],
  config: LiveConfig,
  correlation: { runID: string; sessionID: string | undefined; delegationID: string },
  signal: AbortSignal,
  consumeInput: () => void,
  ctx: CallerContext,
  onMaintenanceLogged: (job: Record<string, unknown>) => void,
) {
  signal.throwIfAborted();
  const provider = createOpenAI({
    baseURL: gatewayAPIBase(config.baseURL),
    apiKey: config.key,
    headers: {
      "Lovable-API-Key": config.key,
      "X-Lovable-AIG-SDK": "vercel-ai-sdk",
    },
  });
  let responseCursor = 0;
  consumeInput();
  const result = streamText({
    model: provider.responses(config.backendModel),
    abortSignal: signal,
    maxRetries: 0,
    stopWhen: stepCountIs(50),
    includeRawChunks: true,
    prepareStep() {
      consumeInput();
      return { messages: [...messages] };
    },
    onStepFinish(step) {
      messages.push(...step.response.messages.slice(responseCursor));
      responseCursor = step.response.messages.length;
    },
    headers: {
      "X-Lovable-AIG-Run-ID": correlation.runID,
      "X-Lovable-AIG-Metadata": JSON.stringify({
        live_session_id: correlation.sessionID,
        delegation_id: correlation.delegationID,
      }),
    },
    providerOptions: {
      openai: {
        store: false,
        forceReasoning: true,
        reasoningEffort: "medium",
        reasoningSummary: "auto",
        include: ["reasoning.encrypted_content"],
      },
    },
    system:
      "Help a spoken student-housing officer answer the latest user question. " +
      "Transcripts may be incomplete or corrected. Use the latest correction. " +
      "Continue from completed tool results; do not repeat completed actions. " +
      "Return verified facts and useful next steps in at most 150 words, in the student's language. " +
      "Use get_my_maintenance for job progress, get_my_tenancy for room/residence, get_my_invoices for payments. " +
      "To report a new issue, collect title, category, priority, location (room or common area) and a short description, " +
      "repeat them back, and only call log_maintenance_issue with confirmed=true after the student clearly agrees. " +
      "Never guess balances, dates or statuses. You have no other tools.",
    messages,
    tools: {
      get_my_tenancy: tool({
        description: "Look up the signed-in student's residence and room allocation.",
        inputSchema: z.object({}).strict(),
        execute: async () => {
          signal.throwIfAborted();
          return runTool("get_my_tenancy", {}, ctx);
        },
      }),
      get_my_maintenance: tool({
        description: "List the signed-in student's recent maintenance jobs with status.",
        inputSchema: z.object({}).strict(),
        execute: async () => {
          signal.throwIfAborted();
          return runTool("get_my_maintenance", {}, ctx);
        },
      }),
      get_my_invoices: tool({
        description: "List the signed-in student's recent invoices and payment status.",
        inputSchema: z.object({}).strict(),
        execute: async () => {
          signal.throwIfAborted();
          return runTool("get_my_invoices", {}, ctx);
        },
      }),
      log_maintenance_issue: tool({
        description:
          "Log a new maintenance issue for the signed-in student. Only call with confirmed=true after the student has clearly confirmed the repeated details.",
        inputSchema: logIssueInput,
        execute: async (args) => {
          signal.throwIfAborted();
          const outcome = await runTool("log_maintenance_issue", args, ctx);
          if (outcome.logged) onMaintenanceLogged(outcome);
          return outcome;
        },
      }),
    },
  });
  let completed = false;
  let stepCompleted = false;
  let failed = false;
  // Drain through HTTP EOF so successful work is not recorded as cancelled by the Gateway.
  for await (const part of result.fullStream) {
    if (part.type === "start-step") stepCompleted = false;
    if (part.type === "raw" && part.rawValue && typeof part.rawValue === "object" && "type" in part.rawValue) {
      if (part.rawValue.type === "response.completed") stepCompleted = true;
      if (part.rawValue.type === "response.failed" || part.rawValue.type === "response.incomplete") failed = true;
    }
    if (part.type === "finish-step" && !stepCompleted) failed = true;
    if (part.type === "error" || part.type === "abort") failed = true;
    if (part.type === "finish") completed = part.finishReason === "stop";
  }
  signal.throwIfAborted();
  if (failed || !completed) throw new Error("The backend response did not complete");
  const answer = await result.text;
  if (!answer.trim()) throw new Error("The backend response had no answer");
  return answer;
}

function* commentaryChunks(content: string) {
  const encoder = new TextEncoder();
  let chunk = "";
  let bytes = 0;
  for (const [word] of content.matchAll(/\S+\s*|\s+/gu)) {
    // Chunks stay well inside the provider's per-append size limit.
    if (chunk && bytes + encoder.encode(word).length > 480) {
      yield chunk;
      chunk = "";
      bytes = 0;
    }
    for (const character of word) {
      const size = encoder.encode(character).length;
      if (bytes + size > 480) {
        yield chunk;
        chunk = "";
        bytes = 0;
      }
      chunk += character;
      bytes += size;
    }
  }
  if (chunk) yield chunk;
}

async function authenticateCaller(token: string, language: string): Promise<LiveCaller | null> {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey || !token) return null;
  const response = await fetch(`${url.replace(/\/+$/, "")}/auth/v1/user`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${token}` },
  });
  if (!response.ok) return null;
  const user = (await response.json().catch(() => null)) as { id?: string; email?: string } | null;
  if (!user?.id) return null;
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: students } = await supabaseAdmin
    .from("students")
    .select("id, first_name, last_name")
    .eq("user_id", user.id);
  const first = students?.[0];
  return {
    userId: user.id,
    email: user.email ?? "",
    studentIds: (students ?? []).map((s) => s.id),
    studentName: [first?.first_name, first?.last_name].filter(Boolean).join(" "),
    language,
  };
}

export function bindLiveConnection(
  browser: LiveSocket,
  configuration: LiveConfig,
  execution: LiveExecutionContext,
  connect: LiveConnector,
): void {
  const config = { ...configuration };
  const runID = crypto.randomUUID();
  const setupAbort = new AbortController();
  let gateway: LiveSocket | undefined;
  let sessionID: string | undefined;
  let starting = false;
  let closing = false;
  let finished = false;
  let revision = 0;
  let task: AbortController | undefined;
  let callerCtx: CallerContext | undefined;
  const pendingDelegations: Array<{ event: ProviderEvent }> = [];
  let completedDelegation: (typeof pendingDelegations)[number] | undefined;
  const backendMessages: ModelMessage[] = [];
  let transcriptCursor = 0;
  let restartTimer: ReturnType<typeof setTimeout> | undefined;
  let startupTimer: ReturnType<typeof setTimeout> | undefined;
  let closeTimer: ReturnType<typeof setTimeout> | undefined;
  let finishDrain: (() => void) | undefined;
  let browserReady = false;
  let greetingRequested = false;
  let greetingCommand: { id: string; type: "instructions" | "commentary" } | undefined;
  let greetingTimer: ReturnType<typeof setTimeout> | undefined;
  const startTimer = setTimeout(() => {
    emit({ type: "app.error", error: { message: "Voice startup message timed out" } });
    stop();
  }, 5000);
  const transcripts: Transcript[] = [];
  const delegations = new Set<string>();

  function emit(event: object) {
    if (browser.readyState !== 1) return;
    try {
      browser.send(JSON.stringify(event));
    } catch {
      stop();
    }
  }

  function close(socket?: LiveSocket) {
    if (!socket || socket.readyState === 3) return;
    try {
      socket.close(1000, "Call ended");
    } catch {
      return;
    }
  }

  function clearGreeting() {
    clearTimeout(greetingTimer);
    greetingCommand = undefined;
  }

  function requestGreeting() {
    const lang = LANGUAGES[callerCtx?.caller.language ?? "en"] ?? LANGUAGES.en;
    const content = (config.openingInstructions ?? lang.opening).trim();
    if (!content || !browserReady || !sessionID || greetingRequested || closing) return;
    greetingRequested = true;
    if (new TextEncoder().encode(content).length > 480) {
      emit({ type: "app.greeting.error", error: { message: "The opening instructions are too long" } });
      return;
    }
    greetingCommand = { id: crypto.randomUUID(), type: "instructions" };
    greetingTimer = setTimeout(() => {
      clearGreeting();
      emit({ type: "app.greeting.error", error: { message: "The opening could not be confirmed" } });
    }, 10_000);
    gateway?.send(
      JSON.stringify({
        type: "session.instructions.append",
        event_id: greetingCommand.id,
        delegation_id: null,
        content,
      }),
    );
  }

  function discardPendingWork() {
    pendingDelegations.length = 0;
    completedDelegation = undefined;
    clearTimeout(restartTimer);
    task?.abort();
  }

  function finish() {
    if (finished) return;
    finished = closing = true;
    clearTimeout(startTimer);
    clearTimeout(startupTimer);
    clearTimeout(closeTimer);
    clearTimeout(restartTimer);
    clearGreeting();
    discardPendingWork();
    setupAbort.abort();
    close(gateway);
    close(browser);
    finishDrain?.();
  }

  function stop() {
    if (closing) return;
    closing = true;
    discardPendingWork();
    clearTimeout(startupTimer);
    clearTimeout(startTimer);
    clearGreeting();
    if (gateway?.readyState === 1) {
      execution.waitUntil(
        new Promise<void>((resolve) => {
          finishDrain = resolve;
        }),
      );
      closeTimer = setTimeout(finish, 15_000);
      try {
        gateway.send(JSON.stringify({ type: "session.close" }));
      } catch {
        finish();
      }
    } else {
      finish();
    }
  }

  function scheduleDelegation() {
    clearTimeout(restartTimer);
    if (closing || task || pendingDelegations.length === 0) return;
    restartTimer = setTimeout(() => void runDelegation(), 300);
  }

  function deliverResult(delegationID: string, answer: string) {
    if (closing) return;
    if (gateway?.readyState !== 1) return stop();
    try {
      for (const content of commentaryChunks(answer)) {
        gateway.send(
          JSON.stringify({
            type: "session.commentary.append",
            event_id: crypto.randomUUID(),
            delegation_id: delegationID,
            content,
          }),
        );
      }
      completedDelegation = pendingDelegations.shift();
    } catch {
      stop();
    }
  }

  async function runDelegation() {
    const pending = pendingDelegations[0];
    const event = pending?.event;
    const id = event?.delegation?.id;
    if (!pending || !event || !id || closing || task || !callerCtx) return;
    if (!transcripts.some(({ role, text }) => role === "user" && text.trim())) return;
    const controller = new AbortController();
    task = controller;
    let taskRevision = revision;
    try {
      const answer = await answerQuestion(
        backendMessages,
        config,
        { runID, sessionID, delegationID: id },
        controller.signal,
        () => {
          const updates = transcripts.slice(transcriptCursor);
          backendMessages.push(...updates.map(({ role, text }) => ({ role, content: text })));
          transcriptCursor = transcripts.length;
          taskRevision = revision;
        },
        callerCtx,
        (job) => {
          emit({ type: "app.maintenance.logged", delegation_id: id, job });
        },
      );
      if (closing || controller.signal.aborted) return;
      if (taskRevision !== revision) return;
      deliverResult(id, answer.trim());
    } catch {
      if (closing || controller.signal.aborted) return;
      backendMessages.push({
        role: "assistant",
        content:
          "The backend attempt failed. Completed tool results remain valid; verify uncertain external actions before any retry.",
      });
      if (taskRevision !== revision) return;
      deliverResult(id, "The backend could not finish the answer. Ask whether the user wants to try again.");
    } finally {
      if (task === controller) task = undefined;
      scheduleDelegation();
    }
  }

  function queueDelegation(event: ProviderEvent) {
    pendingDelegations.push({ event });
    emit({ type: "app.delegation.pending", delegation_id: event.delegation?.id });
    scheduleDelegation();
  }

  function receiveGateway(data: unknown) {
    try {
      if (typeof data !== "string" || data.length > 1024 * 1024) throw new Error("Invalid voice event");
      const event: ProviderEvent = JSON.parse(data);
      if (browser.readyState === 1) browser.send(data);
      if (event.type === "session.closed") return finish();
      if (event.type === "gateway.session.closing" || event.type === "gateway.error" || event.type === "app.error") {
        return stop();
      }
      if (closing) return;
      if (event.type === "gateway.session.created") {
        sessionID = event.session?.id;
        clearTimeout(startupTimer);
        requestGreeting();
      }
      if (
        greetingCommand &&
        event.type === `session.${greetingCommand.type}.appended` &&
        event.client_event_id === greetingCommand.id
      ) {
        if (greetingCommand.type === "instructions") {
          greetingCommand = { id: crypto.randomUUID(), type: "commentary" };
          gateway?.send(
            JSON.stringify({
              type: "session.commentary.append",
              event_id: greetingCommand.id,
              delegation_id: null,
              content: "Begin the conversation now, following the instructions provided.",
            }),
          );
        } else {
          clearGreeting();
          emit({ type: "app.greeting.accepted" });
        }
      } else if (greetingCommand && event.type === "error" && event.error?.client_event_id === greetingCommand.id) {
        clearGreeting();
        emit({ type: "app.greeting.error", error: { message: event.error.message ?? "The opening was rejected" } });
      }
      if (event.type === "session.input_transcript.delta" || event.type === "session.output_transcript.delta") {
        const role = event.type === "session.input_transcript.delta" ? "user" : "assistant";
        if (!event.delta?.trim()) return;
        const listeningSound = role === "user" && Boolean(task) && isListeningSound(event.delta);
        transcripts.push({
          role,
          text: event.delta,
          start_ms: event.start_ms ?? 0,
          end_ms: event.end_ms ?? 0,
          listeningSound,
        });
        if (listeningSound) return;
        if (role === "user") {
          revision++;
          const offset = completedDelegation?.event.offset_ms;
          // Live has no transcript watermark; completed handoffs can receive late context.
          if (
            pendingDelegations.length === 0 &&
            completedDelegation &&
            typeof offset === "number" &&
            Number.isFinite(offset) &&
            offset >= 0 &&
            typeof event.start_ms === "number" &&
            Number.isFinite(event.start_ms) &&
            event.start_ms >= 0 &&
            event.start_ms <= offset
          ) {
            pendingDelegations.push(completedDelegation);
            completedDelegation = undefined;
          }
          if (pendingDelegations.length) {
            emit({ type: "app.delegation.pending", delegation_id: pendingDelegations[0]?.event.delegation?.id });
          }
        }
        scheduleDelegation();
      } else if (event.type === "session.delegation.created") {
        const id = event.delegation?.id;
        if (id && event.delegation?.target === "client" && !delegations.has(id)) {
          delegations.add(id);
          queueDelegation(event);
        }
      }
    } catch {
      emit({ type: "app.error", error: { message: "Invalid voice event or lost connection" } });
      stop();
    }
  }

  async function startSession(sdp: string, token: string, language: string) {
    if (closing || browser.readyState !== 1) return;
    clearTimeout(startTimer);
    startupTimer = setTimeout(() => {
      emit({ type: "app.error", error: { message: "Voice startup timed out" } });
      stop();
    }, 40_000);
    const caller = await authenticateCaller(token, language);
    if (!caller) {
      emit({ type: "app.error", error: { message: "Please sign in again before starting a voice call." } });
      return stop();
    }
    callerCtx = await loadCallerContext(caller);
    const accepted = await connect(
      new URL(`${gatewayAPIBase(config.baseURL)}/live/sessions`).href,
      {
        "Lovable-API-Key": config.key,
        "X-Lovable-AIG-SDK": "fetch",
        "X-Lovable-AIG-Run-ID": runID,
      },
      setupAbort.signal,
    );
    if (closing || browser.readyState !== 1) {
      close(accepted);
      return;
    }
    gateway = accepted;
    gateway.onMessage(receiveGateway);
    gateway.onClose(finish);
    gateway.onError(() => {
      emit({ type: "app.error", error: { message: "Voice gateway connection failed" } });
      stop();
    });
    gateway.send(
      JSON.stringify({
        type: "session.start",
        session: {
          model: config.liveModel,
          instructions: conversationInstructions(caller.language),
          audio: { output: { voice: "marin" } },
          delegation: { type: "client" },
        },
        transport: { type: "webrtc", sdp },
      }),
    );
  }

  browser.onMessage((data) => {
    try {
      if (typeof data !== "string" || data.length > 64 * 1024) throw new Error("Invalid client message");
      const event = JSON.parse(data);
      if (event.type === "session.close") return stop();
      if (closing) return;
      if (!gateway) {
        if (
          starting ||
          event.type !== "app.start" ||
          typeof event.sdp !== "string" ||
          !event.sdp.trim() ||
          typeof event.token !== "string" ||
          !event.token.trim()
        ) {
          throw new Error("Voice startup message required");
        }
        starting = true;
        const language = typeof event.language === "string" ? event.language : "en";
        execution.waitUntil(
          startSession(event.sdp, event.token, language).catch((error) => {
            if (!closing)
              emit({
                type: "app.error",
                error: { message: error instanceof Error ? error.message : "Voice startup failed" },
              });
            stop();
          }),
        );
        return;
      }
      if (event.type === "app.ready") {
        browserReady = true;
        requestGreeting();
        return;
      }
      if (event.type !== "gateway.heartbeat") {
        throw new Error("Unsupported client event");
      }
      if (gateway.readyState !== 1) return stop();
      gateway.send(data);
    } catch {
      emit({ type: "app.error", error: { message: "Voice connection could not be started or continued" } });
      stop();
    }
  });
  browser.onClose(stop);
  browser.onError(stop);
}
