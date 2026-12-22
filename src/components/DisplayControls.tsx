import { LanguageSwitcher } from './LanguageSwitcher';
import { ThemeToggle } from './ThemeToggle';

// Interface language and theme, next to a page's title. On a phone the top bar
// (AppMenu) shows the title and these two controls, so they are hidden here.
export function DisplayControls({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  return (
    <div className="hidden shrink-0 items-center gap-2 md:flex">
      <LanguageSwitcher size={size} />
      <ThemeToggle size={size} />
    </div>
  );
}
