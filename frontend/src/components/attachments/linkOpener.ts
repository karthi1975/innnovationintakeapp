/**
 * Opens a file's short-lived download link. The server marks the file as an attachment, so the browser saves it and
 * the page stays where it is. It is an object so a test can watch it instead of the browser navigating.
 */
export const linkOpener = {
  open(url: string, fileName: string): void {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.rel = 'noopener';
    document.body.append(a);
    a.click();
    a.remove();
  },
};
