import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import { Check, ChevronDown } from "lucide-react";
import { createPortal } from "react-dom";

type OptionProps = {
  value?: string | number;
  disabled?: boolean;
  children?: ReactNode;
};

type ParsedOption = {
  value: string;
  label: string;
  disabled: boolean;
};

type AnimeSelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "multiple">;

function optionText(children: ReactNode) {
  return Children.toArray(children)
    .map((child) => (typeof child === "string" || typeof child === "number" ? String(child) : ""))
    .join("");
}

function parseOptions(children: ReactNode) {
  const options: ParsedOption[] = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === "option") {
      const props = child.props as OptionProps;
      const label = optionText(props.children);
      options.push({
        value: String(props.value ?? label),
        label,
        disabled: Boolean(props.disabled),
      });
      return;
    }
    if (child.type === "optgroup") {
      const props = child.props as { children?: ReactNode };
      options.push(...parseOptions(props.children));
    }
  });
  return options;
}

export function AnimeSelect({
  children,
  value,
  defaultValue,
  onChange,
  disabled,
  className = "",
  "aria-label": ariaLabel,
  title,
}: AnimeSelectProps) {
  const options = useMemo(() => parseOptions(children), [children]);
  const controlled = value !== undefined;
  const [internalValue, setInternalValue] = useState(() => String(defaultValue ?? options[0]?.value ?? ""));
  const selectedValue = String(controlled ? value ?? "" : internalValue);
  const selected = options.find((option) => option.value === selectedValue) ?? options[0];
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() => Math.max(0, options.findIndex((option) => option.value === selectedValue)));
  const [position, setPosition] = useState({ left: 0, top: 0, width: 180, upward: false });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const availableIndexes = options
    .map((option, index) => (option.disabled ? -1 : index))
    .filter((index) => index >= 0);

  function placePopup() {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const estimatedHeight = Math.min(320, options.length * 39 + 12);
    const upward = window.innerHeight - rect.bottom < estimatedHeight + 12 && rect.top > estimatedHeight;
    const width = Math.max(rect.width, Math.min(320, Math.max(...options.map((option) => option.label.length * 15 + 58), 0)));
    setPosition({
      left: Math.min(rect.left, window.innerWidth - width - 10),
      top: upward ? rect.top - 8 : rect.bottom + 8,
      width,
      upward,
    });
  }

  useLayoutEffect(() => {
    if (!open) return;
    placePopup();
    const selectedIndex = options.findIndex((option) => option.value === selectedValue && !option.disabled);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : availableIndexes[0] ?? 0);
  }, [open, options, selectedValue]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!triggerRef.current?.contains(target) && !popupRef.current?.contains(target)) setOpen(false);
    };
    const closeOnLayoutChange = () => setOpen(false);
    document.addEventListener("pointerdown", closeOutside, true);
    window.addEventListener("resize", closeOnLayoutChange);
    window.addEventListener("scroll", closeOnLayoutChange, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      window.removeEventListener("resize", closeOnLayoutChange);
      window.removeEventListener("scroll", closeOnLayoutChange, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    popupRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  function selectOption(option: ParsedOption) {
    if (option.disabled) return;
    if (!controlled) setInternalValue(option.value);
    const event = {
      target: { value: option.value },
      currentTarget: { value: option.value },
    } as ChangeEvent<HTMLSelectElement>;
    onChange?.(event);
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  }

  function moveActive(direction: 1 | -1) {
    if (!availableIndexes.length) return;
    const position = availableIndexes.indexOf(activeIndex);
    const next = position < 0
      ? availableIndexes[0]
      : availableIndexes[(position + direction + availableIndexes.length) % availableIndexes.length];
    setActiveIndex(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) setOpen(true);
      else moveActive(event.key === "ArrowDown" ? 1 : -1);
      return;
    }
    if (event.key === "Home" && open) {
      event.preventDefault();
      setActiveIndex(availableIndexes[0] ?? 0);
      return;
    }
    if (event.key === "End" && open) {
      event.preventDefault();
      setActiveIndex(availableIndexes.at(-1) ?? 0);
      return;
    }
    if ((event.key === "Enter" || event.key === " ") && open) {
      event.preventDefault();
      const option = options[activeIndex];
      if (option) selectOption(option);
    }
  }

  const popup = open && createPortal(
    <div
      ref={popupRef}
      id={listId}
      className={`anime-select-popup ${position.upward ? "opens-up" : ""}`}
      style={{ left: position.left, top: position.top, width: position.width }}
      role="listbox"
      aria-label={ariaLabel || title}
    >
      <i className="anime-select-spark" aria-hidden="true" />
      {options.map((option, index) => (
        <button
          type="button"
          role="option"
          aria-selected={option.value === selectedValue}
          key={`${option.value}-${index}`}
          data-option-index={index}
          className={`${option.value === selectedValue ? "selected" : ""} ${index === activeIndex ? "active" : ""} ${option.label.startsWith("#") ? "tag-option" : ""}`}
          disabled={option.disabled}
          onPointerMove={() => !option.disabled && setActiveIndex(index)}
          onClick={() => selectOption(option)}
        >
          <span className="anime-option-mark"><Check size={13} /></span>
          <span>{option.label}</span>
        </button>
      ))}
    </div>,
    document.body,
  );

  return (
    <span className={`anime-select ${open ? "open" : ""} ${disabled ? "disabled" : ""} ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        className="anime-select-trigger"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        title={title}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleKeyDown}
      >
        <span>{selected?.label || "请选择"}</span>
        <ChevronDown size={15} />
      </button>
      {popup}
    </span>
  );
}
