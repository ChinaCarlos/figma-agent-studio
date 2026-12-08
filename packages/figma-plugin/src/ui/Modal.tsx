import { forwardRef, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Presence } from "@radix-ui/react-presence";
import { useFocusTrap } from "./useFocusTrap";

type Props = {
  open: boolean;
  onClose: () => void;
  onPresenceChange?: (present: boolean) => void;
  busy?: boolean;
  className: string;
  label?: string;
  labelledBy?: string;
  describedBy?: string;
  children: ReactNode;
};

// The surface remains mounted through its exit animation. Focus trapping and
// background inertness end at unmount, not when the close action is requested.
const Surface = forwardRef<HTMLDivElement, Props>(function Surface(
  {
    open,
    onClose,
    onPresenceChange,
    busy,
    className,
    label,
    labelledBy,
    describedBy,
    children,
  },
  ref,
) {
  const dialogRef = useRef<HTMLElement>(null);
  const close = () => {
    if (open && !busy) onClose();
  };
  useFocusTrap(true, dialogRef, close);
  useEffect(() => {
    onPresenceChange?.(true);
    return () => onPresenceChange?.(false);
  }, [onPresenceChange]);
  return (
    <div
      ref={ref}
      className="modal-backdrop"
      data-state={open ? "open" : "closed"}
      onClick={close}
    >
      <section
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        aria-labelledby={labelledBy}
        aria-describedby={describedBy}
        className={className}
        onClick={(event) => event.stopPropagation()}
      >
        {children}
      </section>
    </div>
  );
});

export function Modal(props: Props) {
  return createPortal(
    <Presence present={props.open}>
      <Surface {...props} />
    </Presence>,
    document.body,
  );
}
