import { Directive, ElementRef, HostListener, Input, inject } from '@angular/core';

@Directive({
  selector: '[appPreventDoubleClick]',
  standalone: true
})
export class PreventDoubleClickDirective {
  private el = inject(ElementRef<HTMLButtonElement>);

  @Input() lockDurationMs = 1500;
  private isLocked = false;

  @HostListener('click', ['$event'])
  onClick(event: Event): void {
    if (this.isLocked || this.el.nativeElement.disabled) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }

    this.isLocked = true;
    setTimeout(() => {
      this.isLocked = false;
    }, this.lockDurationMs);
  }
}
