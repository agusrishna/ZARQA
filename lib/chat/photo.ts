/** Photos in the order chat: one JPEG per message, private to the buyer and chat staff. */
// Message text for a photo sent without words; previews and notices show it.
export const PHOTO_TEXT = '📷 Foto';

// Rules accept only this path for a message, so a photo cannot point elsewhere.
export function chatPhotoPath(buyerId: string, orderId: string, messageId: string) {
  return `chat_photos/${buyerId}/${orderId}/${messageId}.jpg`;
}
