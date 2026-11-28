"use client"

import React, { forwardRef, useState, useRef, useEffect, useMemo } from "react";
import { cn } from "@/lib/utils";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "./select";
import { Label } from "./label";
import { Check, ChevronDown, Search } from "lucide-react";

export interface DropdownOption {
  label: string;
  value: string;
}

export interface DropdownGroup {
  label: string;
  options: DropdownOption[];
}

export interface DropdownProps {
  options?: DropdownOption[];
  groups?: DropdownGroup[];
  value?: string;
  values?: string[];
  onChange?: (value: string) => void;
  onMultiChange?: (values: string[]) => void;
  multiple?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  listMaxHeightClass?: string;
  placeholder?: React.ReactNode;
  label?: string;
  labelClassName?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  className?: string;
  buttonClassName?: string;
  id?: string;
  iconClassName?: string;
  align?: "left" | "right";
  isClearable?: boolean;
  contentClassName?: string;
}

export const Dropdown = forwardRef<HTMLDivElement, DropdownProps>(
  (
    {
      options = [],
      groups,
      value,
      values = [],
      onChange,
      onMultiChange,
      multiple = false,
      searchable = false,
      searchPlaceholder = "Search...",
      listMaxHeightClass,
      placeholder = "Select an option",
      label,
      labelClassName,
      error,
      disabled,
      required,
      name,
      className,
      buttonClassName,
      id,
      iconClassName,
      align,
      isClearable,
      contentClassName,
    },
    ref
  ) => {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const containerRef = useRef<HTMLDivElement>(null);

    const useCustomPopover = multiple || searchable || (groups && groups.length > 0);

    useEffect(() => {
      if (!useCustomPopover || !open) return;
      const handleClickOutside = (e: MouseEvent) => {
        if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
          setOpen(false);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") setOpen(false);
      };
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
      return () => {
        document.removeEventListener("mousedown", handleClickOutside);
        document.removeEventListener("keydown", handleKeyDown);
      };
    }, [useCustomPopover, open]);

    useEffect(() => {
      if (!open) setQuery("");
    }, [open]);

    const flatOptions = useMemo(() => {
      if (groups && groups.length > 0) {
        return groups.flatMap((g) => g.options);
      }
      return options;
    }, [groups, options]);

    const filteredGroups = useMemo(() => {
      if (!groups || groups.length === 0) return null;
      const q = query.trim().toLowerCase();
      if (!q) return groups;
      return groups
        .map((g) => ({
          ...g,
          options: g.options.filter((o) => o.label.toLowerCase().includes(q)),
        }))
        .filter((g) => g.options.length > 0);
    }, [groups, query]);

    const filteredOptions = useMemo(() => {
      const q = query.trim().toLowerCase();
      if (!q) return options;
      return options.filter((o) => o.label.toLowerCase().includes(q));
    }, [options, query]);

    const selectedLabels = useMemo(() => {
      if (multiple) {
        return values.map((v) => flatOptions.find((o) => o.value === v)?.label || v);
      }
      if (value) {
        return [flatOptions.find((o) => o.value === value)?.label || value];
      }
      return [];
    }, [multiple, values, value, flatOptions]);

    const handleToggleOption = (optValue: string) => {
      if (multiple) {
        const exists = values.includes(optValue);
        const next = exists ? values.filter((v) => v !== optValue) : [...values, optValue];
        onMultiChange?.(next);
      } else {
        onChange?.(optValue);
        setOpen(false);
      }
    };

    if (useCustomPopover) {
      return (
        <div className={cn("w-full space-y-1.5 relative", className)} ref={(node) => {
          containerRef.current = node;
          if (typeof ref === "function") ref(node);
          else if (ref) (ref as React.MutableRefObject<HTMLDivElement | null>).current = node;
        }}>
          {label && (
            <Label htmlFor={id} className={cn("block text-sm font-medium text-foreground", labelClassName)}>
              {label}
              {required && <span className="text-destructive ml-1">*</span>}
            </Label>
          )}
          <button
            id={id}
            type="button"
            disabled={disabled}
            onClick={() => !disabled && setOpen((prev) => !prev)}
            className={cn(
              "flex w-full items-center justify-between gap-1.5 rounded-lg glass h-10 py-2 pr-2 pl-2.5 text-sm text-left whitespace-nowrap outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer",
              error && "border-error focus:ring-error",
              buttonClassName
            )}
          >
            <span className={cn("truncate flex-1 text-left", selectedLabels.length === 0 && "text-muted-foreground")}>
              {selectedLabels.length > 0 ? selectedLabels.join(", ") : placeholder}
            </span>
            <ChevronDown className={cn("size-4 text-muted-foreground shrink-0 transition-transform", open && "rotate-180", iconClassName)} />
          </button>

          {open && (
            <div
              className={cn(
                "absolute left-0 right-0 z-50 mt-1 rounded-lg glass-popover text-popover-foreground overflow-hidden",
                align === "right" && "right-0 left-auto min-w-full",
                contentClassName
              )}
            >
              {searchable && (
                <div className="p-1.5 border-b border-border/50 flex items-center gap-1.5 bg-transparent">
                  <Search className="w-3.5 h-3.5 text-muted-foreground ml-1 shrink-0" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchPlaceholder}
                    autoFocus
                    className="w-full bg-transparent text-xs sm:text-sm text-foreground placeholder:text-muted-foreground outline-none py-1 pr-1"
                  />
                </div>
              )}

              <div className={cn("overflow-y-auto p-1 custom-scrollbar", listMaxHeightClass || "max-h-60")}>
                {filteredGroups ? (
                  filteredGroups.length === 0 ? (
                    <div className="py-3 px-2 text-center text-xs text-muted-foreground">No options found</div>
                  ) : (
                    filteredGroups.map((group) => (
                      <div key={group.label} className="mb-1 last:mb-0">
                        <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground select-none">
                          {group.label}
                        </div>
                        {group.options.map((opt) => {
                          const isSelected = multiple ? values.includes(opt.value) : value === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => handleToggleOption(opt.value)}
                              className={cn(
                                "w-full flex items-center justify-between gap-2 rounded-md py-1.5 px-2 text-xs sm:text-sm text-left transition-colors cursor-pointer",
                                isSelected
                                  ? "bg-black/8 dark:bg-white/15 text-foreground font-medium"
                                  : "hover:bg-black/5 dark:hover:bg-white/10 text-foreground"
                              )}
                            >
                              <span className="truncate">{opt.label}</span>
                              {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-primary" />}
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )
                ) : filteredOptions.length === 0 ? (
                  <div className="py-3 px-2 text-center text-xs text-muted-foreground">No options found</div>
                ) : (
                  filteredOptions.map((opt) => {
                    const isSelected = multiple ? values.includes(opt.value) : value === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => handleToggleOption(opt.value)}
                        className={cn(
                          "w-full flex items-center justify-between gap-2 rounded-md py-1.5 px-2 text-xs sm:text-sm text-left transition-colors cursor-pointer",
                          isSelected
                            ? "bg-black/8 dark:bg-white/15 text-foreground font-medium"
                            : "hover:bg-black/5 dark:hover:bg-white/10 text-foreground"
                        )}
                      >
                        <span className="truncate">{opt.label}</span>
                        {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-primary" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      );
    }

    return (
      <div className={cn("w-full space-y-1.5", className)} ref={ref}>
        {label && (
          <Label htmlFor={id} className={cn("block text-sm font-medium text-foreground", labelClassName)}>
            {label}
            {required && <span className="text-destructive ml-1">*</span>}
          </Label>
        )}
        <Select
          name={name}
          value={value}
          onValueChange={(val) => {
            if (onChange && val !== null) onChange(val);
          }}
          disabled={disabled}
        >
          <SelectTrigger 
            id={id}
            className={cn(
              "h-10 text-sm text-left w-full",
              error && "border-error focus:ring-error",
              buttonClassName
            )}
          >
            <span className="truncate flex-1 text-left">
              {value ? flatOptions.find(o => o.value === value)?.label || value : <SelectValue placeholder={placeholder} />}
            </span>
          </SelectTrigger>
          <SelectContent align={align === "right" ? "end" : "start"} className={contentClassName}>
            {flatOptions.map((opt) => (
              <SelectItem key={opt.value} value={opt.value}>
                {opt.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }
);
Dropdown.displayName = "Dropdown";

