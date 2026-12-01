import { Directive, ElementRef, HostListener, inject } from '@angular/core';

export function focusFirstInvalidField(root?: ParentNode | null): boolean {
  if (typeof document === 'undefined') return false;

  const container: ParentNode = root || document;
  const candidates = Array.from(
    container.querySelectorAll<HTMLElement>(
      'input, select, textarea, [data-required-invalid="true"]'
    )
  );

  for (const el of candidates) {
    const isInvalid =
      el.getAttribute('data-required-invalid') === 'true' ||
      el.classList.contains('ng-invalid') ||
      (typeof (el as HTMLInputElement).checkValidity === 'function' &&
        !(el as HTMLInputElement).checkValidity());

    if (!isInvalid) continue;

    // If a hidden input backs a custom widget (like the country selector), focus its visible target
    let target: HTMLElement | null = el;
    if (el instanceof HTMLInputElement && el.type === 'hidden') {
      target =
        el.parentElement?.querySelector<HTMLElement>('[data-focus-target]') || null;
    }

    if (!target || !isVisible(target)) continue;

    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      target?.focus({ preventScroll: true });
    }, 180);

    return true;
  }

  return false;
}

function isVisible(element: HTMLElement): boolean {
  return element.getClientRects().length > 0;
}

@Directive({
  selector: 'form',
  standalone: true
})
export class InvalidForm {
  private el = inject(ElementRef<HTMLFormElement>);

  @HostListener('submit')
  onFormSubmit(): void {
    setTimeout(() => {
      focusFirstInvalidField(this.el.nativeElement);
    }, 0);
  }
}
