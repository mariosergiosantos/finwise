import { Link } from "react-router-dom";

export function CTASection() {
  return (
    <section
      id="cta"
      className="relative overflow-hidden px-8 md:px-16 py-24 text-center"
      style={{
        background:
          "linear-gradient(135deg, #060B18 0%, #0D1630 50%, #060B18 100%)",
      }}
    >
      {/* Glow central */}
      <div
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[400px] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse, rgba(44,78,153,0.35) 0%, transparent 70%)",
        }}
      />

      <h2 className="relative font-sans text-[clamp(28px,4vw,44px)] font-extrabold tracking-[-1.5px] leading-[1.15] mb-4">
        Comece a controlar suas{" "}
        <span
          className="bg-clip-text text-transparent"
          style={{ backgroundImage: "linear-gradient(135deg, #38B6E8, #2C4E99)" }}
        >
          finanças hoje mesmo
        </span>
      </h2>

      <p className="relative text-white/50 text-base mb-9">
        Junte-se a quem já decidiu ter mais controle e clareza financeira.
      </p>

      <Link
        to="/auth"
        className="relative inline-block text-base font-bold text-white px-11 py-4 rounded-xl bg-gradient-to-r from-[#2C4E99] to-[#38B6E8] hover:opacity-90 transition-opacity shadow-[0_8px_28px_rgba(44,78,153,0.45)]"
      >
        Criar conta grátis →
      </Link>
    </section>
  );
}
