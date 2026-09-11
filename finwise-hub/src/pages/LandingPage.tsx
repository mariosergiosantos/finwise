import { LandingNav } from "@/components/landing/LandingNav";
import { HeroSection } from "@/components/landing/HeroSection";
import { AISection } from "@/components/landing/AISection";
import { FeaturesSection } from "@/components/landing/FeaturesSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { PricingSection } from "@/components/landing/PricingSection";
import { FAQSection } from "@/components/landing/FAQSection";
import { CTASection } from "@/components/landing/CTASection";
import { LandingFooter } from "@/components/landing/LandingFooter";

const SECTION_DIVIDER = (
  <div
    className="h-px"
    style={{
      background:
        "linear-gradient(90deg, transparent, rgba(255,255,255,0.08), transparent)",
    }}
  />
);

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#060B18] text-white" style={{ colorScheme: "dark" }}>
      <LandingNav />
      <main>
        <HeroSection />
        {SECTION_DIVIDER}
        <AISection />
        {SECTION_DIVIDER}
        <FeaturesSection />
        {SECTION_DIVIDER}
        <HowItWorksSection />
        {SECTION_DIVIDER}
        <PricingSection />
        {SECTION_DIVIDER}
        <FAQSection />
        {SECTION_DIVIDER}
        <CTASection />
      </main>
      {SECTION_DIVIDER}
      <LandingFooter />
    </div>
  );
}
