import { Link } from "react-router-dom";

const LEGAL_LINKS = [
  { label: "Privacidade", to: "/privacidade" },
  { label: "Termos de uso", to: "/termos" },
  { label: "Cookies", to: "/cookies" },
];

export function LandingFooter() {
  return (
    <footer className="flex flex-col md:flex-row items-center justify-between gap-4 px-8 md:px-16 py-8 border-t border-white/[0.07]">
      <div className="font-sans text-base font-extrabold tracking-tight text-white">
        Fin<span className="text-[#38B6E8]">Wise</span> Hub
      </div>

      <nav className="flex gap-6" aria-label="Links legais">
        {LEGAL_LINKS.map(({ label, to }) => (
          <Link
            key={to}
            to={to}
            className="text-[12px] text-white/35 hover:text-white/70 transition-colors"
          >
            {label}
          </Link>
        ))}
      </nav>

      <p className="text-[12px] text-white/25">
        © {new Date().getFullYear()} FinWise Hub. Todos os direitos reservados.
      </p>
    </footer>
  );
}
