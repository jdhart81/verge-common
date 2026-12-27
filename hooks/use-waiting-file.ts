import { useEffect, useState } from 'react';
import { onWaitingChange, waitingFile } from '@/lib/waiting-file.mjs';

/** The file waiting in this tab for the woodland editor, read after the page starts. */
export function useWaitingFile() {
  const [file, setFile] = useState<ReturnType<typeof waitingFile>>(null);
  useEffect(() => {
    const read = () => setFile(waitingFile());
    read();
    const stop = onWaitingChange(read);
    return () => {
      stop();
    };
  }, []);
  return file;
}
