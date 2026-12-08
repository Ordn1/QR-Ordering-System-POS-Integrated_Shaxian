import { useState } from 'react';

import { menuImageUrl } from '../lib/menuImage';

export function useMenuPhoto(filename) {
  const url = menuImageUrl(filename);
  const [failedUrl, setFailedUrl] = useState(null);

  return {
    src: url === failedUrl ? null : url,
    onError: () => setFailedUrl(url),
  };
}
