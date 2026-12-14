import { initialsOf } from '../../models/format';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'md' | 'lg';
  square?: boolean;
}

export function Avatar({ name, src, size = 'md', square }: AvatarProps) {
  return (
    <span className={`avatar ${size === 'lg' ? 'lg' : ''} ${square ? 'square' : ''}`} aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" /> : initialsOf(name)}
    </span>
  );
}
