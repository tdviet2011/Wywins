import logo from '@/assets/logo-mark.png';

/** Biểu tượng mũ cử nhân MOOCraft AI. */
export function Logo({ className = 'brand-logo' }: { className?: string }) {
  return <img className={className} src={logo} alt="MOOCraft AI" />;
}
