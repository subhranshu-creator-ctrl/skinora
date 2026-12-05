import { MODAL_PRESETS, type ModalContent } from "@/data/homepage";

interface FooterProps {
  onOpenModal: (content: ModalContent) => void;
}

export function Footer({ onOpenModal }: FooterProps) {
  return (
    <footer className="bg-surface-container-lowest border-t border-outline-variant py-14 md:py-16">
      <div className="max-w-[1280px] mx-auto px-gutter-lg lg:px-gutter-xl flex flex-col gap-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* Brand Identity */}
          <div className="md:col-span-5 flex flex-col gap-3">
            <a
              href="#home"
              className="font-display text-headline-sm tracking-widest uppercase text-on-surface"
            >
              SKINORA
            </a>
            <p className="font-body text-body-sm text-on-surface-variant max-w-sm text-pretty">
              Intelligent skin and hair care designed around your individual
              needs, for every routine.
            </p>
          </div>

          {/* Explore Links */}
          <div className="md:col-span-3 flex flex-col gap-3">
            <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
              Explore
            </h3>
            <ul className="flex flex-col gap-2.5">
              <li>
                <a
                  href="#skin-care"
                  className="font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out"
                >
                  Skin Care
                </a>
              </li>
              <li>
                <a
                  href="#hair-care"
                  className="font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out"
                >
                  Hair Care
                </a>
              </li>
              <li>
                <a
                  href="#about"
                  className="font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out"
                >
                  About
                </a>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenModal(MODAL_PRESETS.contact)}
                  className="cursor-pointer font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out text-left"
                >
                  Contact
                </button>
              </li>
            </ul>
          </div>

          {/* Legal Links */}
          <div className="md:col-span-2 flex flex-col gap-3">
            <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
              Legal
            </h3>
            <ul className="flex flex-col gap-2.5">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenModal(MODAL_PRESETS.privacy)}
                  className="cursor-pointer font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out text-left"
                >
                  Privacy Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenModal(MODAL_PRESETS.terms)}
                  className="cursor-pointer font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out text-left"
                >
                  Terms and Conditions
                </button>
              </li>
            </ul>
          </div>

          {/* Social Media Placeholders */}
          <div className="md:col-span-2 flex flex-col gap-3">
            <h3 className="font-label text-label-md uppercase tracking-wider text-on-surface">
              Connect
            </h3>
            <ul className="flex flex-col gap-2.5">
              <li>
                <button
                  type="button"
                  onClick={() => onOpenModal(MODAL_PRESETS.instagram)}
                  className="cursor-pointer font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out text-left"
                >
                  Instagram
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenModal(MODAL_PRESETS.linkedin)}
                  className="cursor-pointer font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out text-left"
                >
                  LinkedIn
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onOpenModal(MODAL_PRESETS.twitter)}
                  className="cursor-pointer font-body text-body-sm text-on-surface-variant hover:text-on-surface transition-colors duration-[180ms] ease-out text-left"
                >
                  X / Twitter
                </button>
              </li>
            </ul>
          </div>
        </div>

        <div className="pt-6 border-t border-outline-variant flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="font-body text-body-sm text-on-surface-variant">
            &copy; 2026 SKINORA. All rights reserved.
          </p>
          <p className="font-label text-label-md text-on-surface-variant">
            Foundation Release
          </p>
        </div>
      </div>
    </footer>
  );
}
