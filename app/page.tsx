import { Storefront } from "@/components/storefront";
import { StoreChatWidget } from "@/components/store-chat-widget";

export const dynamic = "force-dynamic";

export default function Home() {
  const chatEnabled =
    process.env.CHATBOT_ENABLED === "true" &&
    process.env.CHATBOT_PUBLIC_ENABLED === "true";

  return (
    <>
      <Storefront />
      {chatEnabled ? <StoreChatWidget /> : null}
    </>
  );
}