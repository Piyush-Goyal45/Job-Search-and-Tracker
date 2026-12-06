/** Gmail's web app opens a message by the hex form of X-GM-MSGID (what the sync stores as gmail_msgid). */
export function gmailLink(msgid: string | null, account?: string) {
  if (!msgid || !/^\d{5,25}$/.test(msgid)) return null;
  const hex = BigInt(msgid).toString(16);
  return `https://mail.google.com/mail/${account ? `?authuser=${encodeURIComponent(account)}` : "u/0/"}#all/${hex}`;
}
