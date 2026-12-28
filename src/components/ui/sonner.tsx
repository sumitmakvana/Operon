import { Toaster as Sonner } from "sonner";
import { toastIcons } from "@/components/ui/toast-icons";
import { useIsMobile } from "@/hooks/use-mobile";

type ToasterProps = React.ComponentProps<typeof Sonner>;

// Desktop: above the utility bar (Notepad, Feedback, Accessibility), which is 44px high.
const DESKTOP_OFFSET = { bottom: 60, right: 20 };
// Mobile: below the page header, away from the bottom navigation.
const MOBILE_OFFSET = { top: "calc(env(safe-area-inset-top, 0px) + 60px)", left: 12, right: 12 };

/** The one toast container of the app. The look is defined in styles.css under "Toasts". */
const Toaster = (props: ToasterProps) => {
  const isMobile = useIsMobile();
  return (
    <Sonner
      theme="dark"
      closeButton
      position={isMobile ? "top-center" : "bottom-right"}
      offset={isMobile ? MOBILE_OFFSET : DESKTOP_OFFSET}
      mobileOffset={MOBILE_OFFSET}
      icons={toastIcons}
      className="app-toaster"
      {...props}
    />
  );
};

export { Toaster };
