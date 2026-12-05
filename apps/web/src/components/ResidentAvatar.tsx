import { useState } from 'react';
import { avatarDetails } from '../queue';
import type { Illustration, Photo, Portrait } from '../types';

/** The illustrations staff choose from, with words for anyone who cannot see them. */
export const PORTRAITS: { id: Illustration; label: [string, string] }[] = [
  { id: 'grandmother-1', label: ['Grandmother with a grey bob, in a lilac kimono', 'グレーのボブヘアで、薄紫の着物を着たおばあさん'] },
  { id: 'grandmother-2', label: ['Grandmother with white curls and glasses, knitting', '白い巻き毛に眼鏡をかけ、編み物をしているおばあさん'] },
  { id: 'grandmother-3', label: ['Grandmother in a red beret and brown coat', '赤いベレー帽に茶色のコートのおばあさん'] },
  { id: 'grandmother-4', label: ['Grandmother with grey curls and glasses, holding a cat', 'グレーの巻き毛に眼鏡をかけ、猫を抱いたおばあさん'] },
  { id: 'grandmother-5', label: ['Grandmother in an orange headscarf and earrings', 'オレンジのスカーフを頭に巻き、イヤリングをしたおばあさん'] },
  { id: 'grandfather-1', label: ['Grandfather in a flat cap and navy jacket', 'ハンチング帽に紺のジャケットのおじいさん'] },
  { id: 'grandfather-2', label: ['Grandfather with grey hair and a green cardigan, with a cane', 'グレーの髪に緑のカーディガンで、杖をついたおじいさん'] },
  { id: 'grandfather-3', label: ['Grandfather in a bucket hat, with a backpack', 'バケットハットをかぶり、リュックを背負ったおじいさん'] },
  { id: 'grandfather-4', label: ['Grandfather with a white beard and glasses, with a coffee', '白いひげに眼鏡をかけ、コーヒーを持ったおじいさん'] },
  { id: 'grandfather-5', label: ['Grandfather with a grey beard, in a hooded jacket', 'グレーのひげで、フード付きの上着を着たおじいさん'] },
];

export const isPhoto = (portrait: Portrait): portrait is Photo => portrait.startsWith('data:image/');

export const portraitSrc = (portrait: Portrait) => (isPhoto(portrait) ? portrait : `/avatars/${portrait}.png`);

export function ResidentAvatar({ id, name, portrait }: { id: string; name: string; portrait?: Portrait | null | undefined }) {
  const { initials, color } = avatarDetails(id, name);
  const [missing, setMissing] = useState<string | null>(null);
  const src = portrait ? portraitSrc(portrait) : null;
  // The adjacent full name carries the accessible identity; the colour conveys no clinical state.
  if (src && missing !== src) {
    return (
      <span className={`resident-avatar avatar-${color} has-portrait`} aria-hidden="true">
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setMissing(src)} />
      </span>
    );
  }
  return <span className={`resident-avatar avatar-${color}`} aria-hidden="true">{initials}</span>;
}
