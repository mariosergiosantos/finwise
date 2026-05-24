import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { label: "IA", id: "ia" },
  { label: "Funcionalidades", id: "funcionalidades" },
  { label: "Como funciona", id: "como-funciona" },
  { label: "Planos", id: "planos" },
  { label: "FAQ", id: "faq" },
];

function scrollTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

export function LandingNav() {
  return (
    <nav
      className={cn(
        "sticky top-0 z-50 flex items-center justify-between",
        "px-8 md:px-16 py-4",
        "border-b border-white/[0.06]",
        "bg-[#060B18]/85 backdrop-blur-md",
      )}
    >
      <div className="font-sans text-xl font-extrabold tracking-tight text-white">
        Fin<span className="text-[#38B6E8]">Wise</span> Hub
      </div>

      <ul className="hidden md:flex gap-7 list-none m-0 p-0">
        {NAV_LINKS.map(({ label, id }) => (
          <li key={id}>
            <button
              type="button"
              onClick={() => scrollTo(id)}
              className="text-sm text-white/55 hover:text-white transition-colors bg-transparent border-none cursor-pointer font-sans"
            >
              {label}
            </button>
          </li>
        ))}
      </ul>

      <Link
        to="/auth"
        className="text-sm font-semibold text-white px-5 py-2 rounded-lg bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] hover:opacity-90 transition-opacity"
      >
        Começar grátis
      </Link>
    </nav>
  );
}
