import { z } from "zod";

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1).max(300),
  previous: z.object({
    terms: z.array(z.string().trim().min(1).max(40)).max(5),
    maxPrice: z.number().finite().min(0).max(100000).nullable(),
  }).optional(),
  mode: z.enum(["ai", "guided"]),
  consent: z.literal(true),
}).strict();

export const searchPlanSchema = z.object({
  intent: z.enum(["search", "help", "restricted"]),
  terms: z.array(z.string().trim().min(1).max(40)).max(5),
  maxPrice: z.number().finite().min(0).max(100000).nullable(),
}).strict();
export type SearchPlan = z.infer<typeof searchPlanSchema>;
export type ChatRequest = z.infer<typeof chatRequestSchema>;
export type ChatProduct = {
  productId: number; variantId: number; slug: string; productName: string;
  sku: string; variantName: string | null; unit: string; price: number;
  stock: number; imageUrl: string | null; brand: string | null; category: string;
};
export type ChatReply = {
  mode: "ai" | "guided"; message: string; notice: string | null;
  products: ChatProduct[]; plan: SearchPlan;
};

export function normalizeChatText(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// This is an extra guard for a controlled pilot, not a personal-data anonymizer.
export function restrictedChatInput(message: string) {
  const text = normalizeChatText(message);
  return /@|https?:\/\/|(?:\d[\s()+.-]*){9,}/i.test(text)
    || /\b(mi nombre|me llamo|mi direccion|mi domicilio|calle|colonia|codigo postal|mi telefono|mi correo|tarjeta|contrasena|diagnostico|diabetes|diabetico|embaraz|lactancia|medicamento|medicacion|hipertens|enfermedad|menor de edad|tengo \d{1,2} anos|dosis|dosificacion|curar|tratar|ansiedad|depresion|rinon|renal|higado|hepat|alerg|sintomas)/.test(text);
}

const aliases: Record<string, string> = {
  proteina: "protein", proteinas: "protein", proteins: "protein",
  creatina: "creatin", creatinas: "creatin", creatine: "creatin",
  vitaminas: "vitamin", vitamina: "vitamin", vitaminasymultivitaminicos: "vitamin",
  vainilla: "vanilla", fresa: "strawberry",
};
const stopWords = new Set("busco buscar quiero dame muestra muestrame mostrar una un unos unas la el las los de del para por con y en me mi que cual cuales opciones productos producto suplemento suplementos menos hasta maximo pesos presupuesto tengo algo barato baratos economico economicos favor puedes ahora mejor recomienda recomiendame recomendar sirve gracias hola necesito hay ver cuesta precio comprar agregar agrega anade carrito unidad unidades piezas pieza mas ordena ordenar disponible disponibles chocolate".split(" "));
// Keep chocolate: it is a useful product filter, unlike conversational words.
stopWords.delete("chocolate");

export function searchTerms(message: string) {
  const withoutBudget = normalizeChatText(message).replace(/\$\s*[\d,.]+|(?:menos de|hasta|maximo|presupuesto(?: de)?)\s*\$?\s*[\d,.]+/g, "");
  return [...new Set(withoutBudget.replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter(word => word.length > 1 && !stopWords.has(word) && !/^\d+$/.test(word))
    .map(word => aliases[word] || word))].slice(0, 5);
}

export function localSearchPlan(input: ChatRequest): SearchPlan {
  if (restrictedChatInput(input.message)) return { intent: "restricted", terms: [], maxPrice: null };
  const text = normalizeChatText(input.message);
  const amount = text.match(/(?:menos de|hasta|maximo|presupuesto(?: de)?|\$)\s*\$?\s*([\d,]+(?:\.\d{1,2})?)/);
  const terms = searchTerms(input.message);
  const followup = /^(y |ahora |de |con |por |menos |hasta |maximo |presupuesto |\$)/.test(text);
  return {
    intent: terms.length || input.previous?.terms.length ? "search" : "help",
    terms: followup ? [...new Set([...(input.previous?.terms || []), ...terms])].slice(0, 5) : terms,
    maxPrice: amount ? Math.min(100000, Number(amount[1].replace(/,/g, "")))
      : followup ? input.previous?.maxPrice ?? null : null,
  };
}

export type ChatBudget = { day: string; minute: number; dayCount: number; minuteCount: number };
export function nextChatBudget(previous: unknown, now = Date.now(), limits = { day: 20, minute: 4 }): ChatBudget | null {
  const day = new Date(now).toISOString().slice(0, 10);
  const minute = Math.floor(now / 60000);
  const parsed = z.object({ day: z.string(), minute: z.number().int(), dayCount: z.number().int().nonnegative(), minuteCount: z.number().int().nonnegative() }).safeParse(previous);
  const old = parsed.success ? parsed.data : null;
  const dayCount = old?.day === day ? old.dayCount : 0;
  const minuteCount = old?.minute === minute ? old.minuteCount : 0;
  // Conservative shared pilot budget, independent of Google's actual quota.
  if (dayCount >= limits.day || minuteCount >= limits.minute) return null;
  return { day, minute, dayCount: dayCount + 1, minuteCount: minuteCount + 1 };
}

// Only these developer-authored words can leave the public assistant for Gemini.
// Unknown text stays in the local search; this is an allowlist, not PII redaction.
const publicVocabulary = new Set("protein whey isolate iso creatin vitamin multivitamin amino bcaa eaa accesorios shaker chocolate vanilla strawberry cookies cream banana mango limon lemon berry blue razz watermelon peanut butter cafe coffee mocha dym dymatize optimum nutrition on sparta spartan ryse birdman gat muscletech mutant rule raw bsn clp ins parks almix almx animal universal evl now gnc allmax cellucor c4 gold plant vegan vegana vegano hidrolizada aislada monohidratada monohydrate lbs lb grs gramos caps capsulas tabletas serv servicios".split(" "));

export function publicGeminiInput(plan: SearchPlan): ChatRequest | null {
  if (plan.intent !== "search" || !plan.terms.length) return null;
  if (plan.terms.some(restrictedChatInput)) return null;
  const terms = [...new Set(plan.terms.flatMap(searchTerms))];
  if (!terms.length || terms.some(term => !publicVocabulary.has(term))) return null;
  // No original message, budget, cookies, IP, user identity or history is included.
  return { message: terms.join(" "), mode: "ai", consent: true };
}

export function catalogMessage(plan: SearchPlan, count: number) {
  if (plan.intent === "restricted") return "Esta prueba solo ayuda a buscar productos por categoría, marca, sabor y presupuesto. No escribas datos personales o de salud. Para asesoría de salud consulta a un profesional.";
  if (plan.intent === "help") return "¿Qué producto buscas? Puedes elegir una categoría o escribir, por ejemplo: proteína de chocolate por menos de $900. Para ajustar cantidades o quitar productos abre el carrito.";
  return count ? "Estas opciones coinciden con tu búsqueda y tienen existencia. Revisa la presentación y pulsa Agregar 1 para elegir. Los precios y la disponibilidad se validan otra vez al registrar el pedido."
    : "No encontré opciones disponibles con esos filtros. Prueba otra marca, sabor o presupuesto, o inicia una búsqueda nueva.";
}
