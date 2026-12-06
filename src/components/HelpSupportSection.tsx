import { SupportEnquiryForm } from "@/components/SupportEnquiryForm";
import { SUPPORT_EMAIL } from "@/lib/support/constants";

export function HelpSupportSection() {
  return (
    <section
      id="support"
      aria-label="Help and Support"
      className="scroll-mt-16 w-full bg-surface-container-low text-on-surface border-t border-outline-variant/60"
    >
      <div className="w-full max-w-[1440px] mx-auto px-6 md:px-10 lg:px-16 py-24 lg:py-32 grid grid-cols-1 lg:grid-cols-12 items-start gap-12 lg:gap-16">
        {/* LEFT: Contact Us & Official Support Email */}
        <div className="lg:col-span-5 flex flex-col items-start gap-6">
          <span className="font-label text-label-sm uppercase text-on-surface-variant">
            08 / HELP &amp; SUPPORT
          </span>
          <h2 className="font-display text-headline-lg lg:text-display-lg text-on-surface text-balance">
            Here Whenever You Need Guidance.
          </h2>
          <p className="font-body text-body-lg text-on-surface-variant text-pretty max-w-[42ch]">
            Reach our support desk directly for questions about AI skin or hair
            analysis, your account, subscriptions, or technical assistance.
          </p>
        </div>

        {/* RIGHT: Help & Support Enquiry Form */}
        <div className="lg:col-span-7">
          <div className="bg-surface-container-lowest border border-outline-variant/80 rounded-lg p-6 lg:p-10 flex flex-col gap-6">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-outline-variant/60">
              <div className="flex flex-col gap-1">
                <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                  Direct Support Form
                </span>
                <h3 className="font-display text-headline-md text-on-surface">
                  Send an Enquiry
                </h3>
              </div>
              <span className="font-label text-mono-xs uppercase text-on-surface-variant">
                {SUPPORT_EMAIL}
              </span>
            </div>

            <SupportEnquiryForm />
          </div>
        </div>
      </div>
    </section>
  );
}
