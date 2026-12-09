import { getChatGPTUser } from '@/app/chatgpt-auth';
import { JoinCoop } from '@/components/join-coop';
export const dynamic = 'force-dynamic';
export default async function Join() {
  const user = await getChatGPTUser();
  return <JoinCoop signedIn={!!user} displayName={user?.displayName ?? ''} />;
}
