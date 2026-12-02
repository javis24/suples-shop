import { ApiError } from "@/lib/api";
import { chatRequestSchema, localSearchPlan, catalogMessage, restrictedChatInput, publicGeminiInput, searchTerms, type ChatReply } from "@/lib/shop-chat";
import { geminiSearchPlan } from "@/lib/shop-chat-gemini";
import { chatCatalog } from "@/lib/shop-chat-catalog";
import { consumeChatBudget, consumePublicChatBudget } from "@/lib/shop-chat-quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
const noStore = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  try {
    if (process.env.CHATBOT_ENABLED !== "true" || process.env.CHATBOT_PUBLIC_ENABLED !== "true") throw new ApiError(404, "El asistente no está disponible.");
    let origin: URL | null = null;
    try { origin = new URL(request.headers.get("origin") || ""); } catch { /* rejected below */ }
    const host = request.headers.get("host") || new URL(request.url).host;
    if (!origin || !["https:", "http:"].includes(origin.protocol) || origin.host !== host) throw new ApiError(403, "Solicitud no permitida.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ApiError(415, "Envía un mensaje válido.");
    const reader = request.body?.getReader();
    if (!reader) throw new ApiError(400, "Falta el mensaje.");
    const decoder = new TextDecoder();
    let raw = "", size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4096) { await reader.cancel(); throw new ApiError(413, "El mensaje es demasiado largo."); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    let body: unknown;
    try { body = JSON.parse(raw); } catch { throw new ApiError(400, "El mensaje no es válido."); }
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) throw new ApiError(422, "Escribe una búsqueda y confirma que eres mayor de edad.");
    const input = parsed.data;
    if (input.previous?.terms.some(restrictedChatInput)) throw new ApiError(422, "Utiliza solo filtros de productos.");
    if (!await consumePublicChatBudget()) throw new ApiError(429, "El asistente está ocupado. Intenta más tarde o busca directamente en el catálogo.");
    let plan = localSearchPlan(input);
    let mode: ChatReply["mode"] = "guided";
    let notice: string | null = null;
    const safeInput = publicGeminiInput(plan);
    // This first free public rollout targets adults shopping in Mexico.
    // Elsewhere (or with no platform country signal) search remains local.
    const local = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname);
    const mexico = process.env.VERCEL === "1" && request.headers.get("x-vercel-ip-country") === "MX";
    if (input.mode === "ai" && safeInput && (local || mexico)) {
      try {
        if (!process.env.GEMINI_API_KEY?.trim() || !await consumeChatBudget()) throw new Error("LOCAL_SEARCH");
        const suggested = await geminiSearchPlan(safeInput);
        // Gemini cannot remove a customer filter, invent another one or alter the budget.
        const expected = new Set(safeInput.message.split(" "));
        const returned = new Set(suggested.terms.flatMap(searchTerms));
        if (suggested.intent !== "search" || expected.size !== returned.size || [...expected].some(term => !returned.has(term))) throw new Error("LOCAL_SEARCH");
        plan = { ...plan, terms: [...returned] };
        mode = "ai";
      } catch {
        notice = "Seguimos buscando directamente en el catálogo de la tienda.";
      }
    }
    const products = await chatCatalog(plan);
    const message = catalogMessage(plan, products.length).replace("Esta prueba solo ayuda", "Este asistente solo ayuda");
    return Response.json({ success: true, data: { mode, message, notice, products, plan } satisfies ChatReply }, { headers: noStore });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 503;
    const message = error instanceof ApiError ? error.message : "No fue posible consultar el catálogo. Intenta nuevamente en unos segundos.";
    return Response.json({ success: false, error: { message } }, { status, headers: { ...noStore, ...(status === 429 ? { "Retry-After": "60" } : {}) } });
  }
}
