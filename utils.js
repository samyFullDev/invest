/* Auto-corrigé : 1 décembre 2025 - Normalisation utilitaires & validation */
(function attachUtils(global) {
  let PHONE_REGEX = /^\+\d{8,15}$/;

  const setPhoneRegex = (re) => {
    PHONE_REGEX = re;
  };

  const normalizePhone = (phone) => {
    if (!phone) return '';
    return String(phone)
      .trim()
      .replace(/\s+/g, '')
      .replace(/[^+\d]/g, '');
  };

  const isValidPhone = (phone) => PHONE_REGEX.test(normalizePhone(phone));

  const validatePhone = (phone) => isValidPhone(phone);

  const formatCurrency = (v) => `${new Intl.NumberFormat('fr-FR').format(Number(v || 0))} FCFA`;

  const formatDateTZ = (ts, tz = 'Africa/Douala') => {
    try {
      return new Date(ts).toLocaleString('fr-FR', { timeZone: tz });
    } catch (e) {
      return new Date(ts).toLocaleString();
    }
  };

  const generateId = (prefix = 'id') => `${prefix}_${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}`;

  const downloadJSON = (filename, obj) => {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const readJSONFile = (file) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('File read error'));
      reader.onload = () => {
        try {
          resolve(JSON.parse(reader.result));
        } catch (e) {
          reject(e);
        }
      };
      reader.readAsText(file);
    });

  const api = {
    setPhoneRegex,
    normalizePhone,
    isValidPhone,
    validatePhone,
    formatCurrency,
    formatDateTZ,
    generateId,
    downloadJSON,
    readJSONFile
  };

  global.utils = api;
})(typeof window !== 'undefined' ? window : globalThis);

// NOTE: No localStorage/sessionStorage/IndexedDB/cookies per spec.
