"use client";

import { startTransition, useEffect, useId, useState } from "react";
import { checkWebsiteAddressAction } from "@/lib/actions/multiple-website-actions";
import { subdomainFormatError } from "@/lib/subdomain";

export type AddressCheck = typeof checkWebsiteAddressAction;
type AddressPickerProps = {
  value: string;
  onChange: (value: string) => void;
  exclude?: string;
  businessName?: string;
  onAvailable?: (available: boolean, checkedValue: string) => void;
  checkAddress?: AddressCheck;
};

// A new address gets a fresh status component before its debounce starts.
// An old request cannot leave suggestions or an available state behind.
function AddressAvailability({
  value,
  exclude,
  businessName,
  onAvailable,
  onSelect,
  statusId,
  checkAddress = checkWebsiteAddressAction,
}: Omit<AddressPickerProps, "onChange"> & {
  onSelect: (value: string) => void;
  statusId: string;
}) {
  const formatError = subdomainFormatError(value);
  const [result, setResult] = useState<{
    available: boolean;
    error: string;
    suggestions: string[];
  } | null>(null);

  useEffect(() => {
    if (formatError) return;
    let active = true;
    const timer = setTimeout(() => {
      startTransition(async () => {
        try {
          const response = await checkAddress(value, exclude, {
            name: businessName,
          });
          if (!active) return;
          setResult(response);
          onAvailable?.(response.available, value);
        } catch {
          if (!active) return;
          setResult({
            available: false,
            error: "Could not check availability. Edit the address to retry.",
            suggestions: [],
          });
          onAvailable?.(false, value);
        }
      });
    }, 400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [value, exclude, businessName, formatError, onAvailable, checkAddress]);

  return (
    <>
      <p id={statusId} role="status" aria-live="polite" className="text-sm text-ink-muted">
        {!value
          ? "Enter a name to check availability."
          : formatError ||
            (!result
              ? "Checking availability…"
              : result.error ||
                (result.available
                  ? "This address is available."
                  : "That address is taken. Try another name or a suggestion."))}
      </p>
      {result && result.suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-ink-muted">Available suggestions:</span>
          {result.suggestions.map((suggestion) => (
            <button
              type="button"
              key={suggestion}
              onClick={() => onSelect(suggestion)}
              className="min-h-11 max-w-full break-all rounded-full border border-border bg-paper px-3 py-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {suggestion}.jktl.com.ng
            </button>
          ))}
        </div>
      )}
    </>
  );
}

export function AddressPicker({
  value,
  onChange,
  exclude,
  businessName,
  onAvailable,
  checkAddress,
}: AddressPickerProps) {
  const id = useId();
  function change(nextValue: string) {
    onAvailable?.(false, nextValue);
    onChange(nextValue);
  }
  return (
    <div className="min-w-0 space-y-3">
      <label htmlFor={id} className="block text-sm font-semibold">
        Choose your free website address
      </label>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input
          id={id}
          value={value}
          onChange={(e) => change(e.target.value.toLowerCase().trim())}
          aria-describedby={`${id}-suffix ${id}-status ${id}-help`}
          aria-invalid={Boolean(value && subdomainFormatError(value))}
          autoCapitalize="off"
          autoComplete="off"
          spellCheck={false}
          maxLength={30}
          minLength={3}
          required
          className="min-w-0 flex-1 rounded-xl border border-border bg-paper p-3 text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          placeholder="your-business"
        />
        <span id={`${id}-suffix`} className="text-sm text-ink-muted">.jktl.com.ng</span>
      </div>
      <AddressAvailability
        key={JSON.stringify([value, exclude, businessName])}
        value={value}
        exclude={exclude}
        businessName={businessName}
        onAvailable={onAvailable}
        checkAddress={checkAddress}
        onSelect={change}
        statusId={`${id}-status`}
      />
      <p id={`${id}-help`} className="text-xs leading-6 text-ink-muted">
        Use 3–30 letters, numbers or hyphens. You can edit the suggested address.
        Availability is checked again when the address is saved.
      </p>
    </div>
  );
}
