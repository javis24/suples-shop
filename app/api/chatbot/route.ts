import { ApiError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { chatRequestSchema, localSearchPlan, catalogMessage, restrictedChatInput, type ChatReply } from "@/lib/shop-chat";
import { geminiSearchPlan } from "@/lib/shop-chat-gemini";
import { chatCatalog } from "@/lib/shop-chat-catalog";
import { consumeChatBudget } from "@/lib/shop-chat-quota";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;
const headers = { "Cache-Control": "private, no-store" };
const enabled = () => process.env.CHATBOT_ENABLED === "true";

export async function POST(request: Request) {
  try {
    if (!enabled()) throw new ApiError(404, "La prueba del chatbot está desactivada.");
    // Server authorization is mandatory even if the caller bypasses the page.
    await requireUser(["ADMIN"]);
    // Next may construct request.url with an internal hostname behind a proxy.
    // Compare with the HTTP Host received for this request, never a client body field.
    let origin: URL | null = null;
    try { origin = new URL(request.headers.get("origin") || ""); } catch { /* rejected below */ }
    const host = request.headers.get("host") || new URL(request.url).host;
    if (!origin || !["https:", "http:"].includes(origin.protocol) || origin.host !== host) throw new ApiError(403, "Solicitud no permitida.");
    if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) throw new ApiError(415, "Envía JSON.");
    // Enforce size while reading; do not trust Content-Length.
    const reader = request.body?.getReader();
    if (!reader) throw new ApiError(400, "Falta el mensaje.");
    const decoder = new TextDecoder();
    let raw = "", size = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 4096) { await reader.cancel(); throw new ApiError(413, "El mensaje es demasiado grande."); }
        raw += decoder.decode(value, { stream: true });
      }
      raw += decoder.decode();
    } finally { reader.releaseLock(); }
    let body: unknown;
    try { body = JSON.parse(raw); } catch { throw new ApiError(400, "El mensaje no es válido."); }
    const parsed = chatRequestSchema.safeParse(body);
    if (!parsed.success) throw new ApiError(422, "Revisa el mensaje y acepta las condiciones de la prueba.");
    const input = parsed.data;
    // Validate previous filters too: clients may tamper with all submitted data.
    if (input.previous?.terms.some(restrictedChatInput)) throw new ApiError(422, "Usa solo filtros de productos, sin datos personales.");
    let plan = localSearchPlan(input);
    let mode: ChatReply["mode"] = "guided";
    let notice: string | null = null;
    if (input.mode === "ai" && plan.intent !== "restricted") {
      try {
        if (!process.env.GEMINI_API_KEY?.trim()) throw new Error("CHAT_AI_CONFIG");
        if (!await consumeChatBudget()) throw new Error("CHAT_PILOT_LIMIT");
        plan = await geminiSearchPlan(input);
        mode = "ai";
      } catch {
        // Provider errors are deliberately not logged; local search still works.
        notice = "La IA no está disponible o alcanzó el límite de la prueba. Se aplicó la búsqueda sin IA; también puedes usar los botones.";
      }
    }
    const products = await chatCatalog(plan);
    return Response.json({ success: true, data: { mode, message: catalogMessage(plan, products.length), notice, products, plan } satisfies ChatReply }, { headers });
  } catch (error) {
    // No request, provider response, credential, or DB connection string in logs.
    const status = error instanceof ApiError ? error.status : 503;
    const message = error instanceof ApiError ? error.message : "No fue posible consultar el catálogo. Intenta nuevamente en unos segundos.";
    return Response.json({ success: false, error: { message } }, { status, headers });
  }
}
