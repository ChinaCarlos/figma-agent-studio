import { useRef, useState, type ReactNode } from "react";
import * as Primitive from "@radix-ui/react-select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";
import "./select.css";

export function Select({
  label,
  value,
  options,
  onChange,
  disabled,
  icon,
  compact = false,
  valueLabel,
}: {
  label: string;
  value: string;
  options: { value: string; label: string; description?: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
  icon?: ReactNode;
  compact?: boolean;
  valueLabel?: string;
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [container, setContainer] = useState<HTMLElement>();
  // Keep dropdowns inside an owning dialog's focus/inert boundary.
  return (
    <Primitive.Root
      value={value}
      onValueChange={onChange}
      disabled={disabled}
      onOpenChange={(open) => {
        if (open)
          setContainer(
            trigger.current?.closest<HTMLElement>('[role="dialog"]') ??
              undefined,
          );
      }}
    >
      <Primitive.Trigger
        ref={trigger}
        className={`select-trigger ${compact ? "compact" : ""}`}
        aria-label={label}
      >
        {icon}
        <Primitive.Value>{valueLabel}</Primitive.Value>
        <Primitive.Icon>
          <ChevronDown size={14} aria-hidden="true" />
        </Primitive.Icon>
      </Primitive.Trigger>
      <Primitive.Portal container={container}>
        <Primitive.Content
          className="select-content"
          data-select-dropdown="true"
          position="popper"
          align={container ? "end" : "start"}
          collisionBoundary={container}
          sideOffset={6}
          collisionPadding={12}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.stopPropagation();
          }}
        >
          <Primitive.ScrollUpButton className="select-scroll">
            <ChevronUp size={14} />
          </Primitive.ScrollUpButton>
          <Primitive.Viewport className="select-options">
            {options.map((option) => (
              <Primitive.Item
                className="select-option"
                key={option.value}
                value={option.value}
                textValue={option.label}
              >
                <span className="select-option-copy">
                  <Primitive.ItemText>{option.label}</Primitive.ItemText>
                  {option.description && <small>{option.description}</small>}
                </span>
                <Primitive.ItemIndicator>
                  <Check size={15} aria-hidden="true" />
                </Primitive.ItemIndicator>
              </Primitive.Item>
            ))}
          </Primitive.Viewport>
          <Primitive.ScrollDownButton className="select-scroll">
            <ChevronDown size={14} />
          </Primitive.ScrollDownButton>
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
