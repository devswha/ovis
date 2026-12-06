### Fixed
- Typing past the right edge of a wide unfolded terminal grid on a narrow screen now scrolls the
  viewport horizontally to keep the cursor column in view, returning to column 0 once the cursor
  fits from the left edge again.
- Typing or starting an IME composition after scrolling up or sideways on an adopted, folded or
  native-scrolled terminal now re-engages cursor following and returns the viewport to the cursor,
  while mouse reports, focus events and automatic terminal replies leave the scroll position alone.
