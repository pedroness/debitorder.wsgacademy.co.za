function johannesburgDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-ZA', {
    timeZone: 'Africa/Johannesburg',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric'
  }).formatToParts(date);
  const value = type => Number(parts.find(part => part.type === type).value);
  return { year: value('year'), month: value('month'), day: value('day') };
}

function isoDate(year, month, day) {
  return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function parseTypedDate(text) {
  const value = String(text || '').trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  let year;
  let month;
  let day;
  if (match) {
    year = Number(match[1]);
    month = Number(match[2]);
    day = Number(match[3]);
  } else {
    match = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/.exec(value);
    if (!match) return '';
    day = Number(match[1]);
    month = Number(match[2]);
    year = Number(match[3]);
  }
  const iso = isoDate(year, month, day);
  const parsed = new Date(iso + 'T00:00:00');
  if (parsed.getFullYear() !== year || parsed.getMonth() + 1 !== month || parsed.getDate() !== day) return '';
  return iso;
}

function dateInBirthdayRange(iso) {
  if (!iso) return '';
  const today = johannesburgDateParts();
  const max = isoDate(today.year, today.month, today.day);
  const min = isoDate(today.year - 100, today.month, today.day);
  return iso >= min && iso <= max ? iso : '';
}

function parseEightDigits(digits) {
  const dayMonth = dateInBirthdayRange(parseTypedDate(digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4)));
  if (dayMonth) return dayMonth;
  return dateInBirthdayRange(parseTypedDate(digits.slice(0, 4) + '-' + digits.slice(4, 6) + '-' + digits.slice(6)));
}

function displayDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? match[3] + '/' + match[2] + '/' + match[1] : '';
}

function prepareDateInput(input) {
  if (!input.isConnected || input.dataset.typedDate) return;
  const locked = input.readOnly;
  const today = johannesburgDateParts();
  const max = isoDate(today.year, today.month, today.day);
  const min = isoDate(today.year - 100, today.month, today.day);
  const raw = input.dataset.rawDate || input.getAttribute('value') || input.value || '';
  const iso = parseTypedDate(raw);
  input.type = 'text';
  input.dataset.typedDate = '1';
  input.placeholder = 'DD/MM/YYYY';
  input.inputMode = 'numeric';
  input.autocomplete = input.name === 'birthday' ? 'bday' : 'off';
  input.title = locked ? 'DD/MM/YYYY' : 'Type the numbers. The slashes are added for you, or choose the date from the calendar.';
  input.maxLength = 10;
  input.min = min;
  input.max = max;
  input.readOnly = locked;
  input.value = iso ? displayDate(iso) : input.value;

  const wrap = document.createElement('span');
  wrap.className = 'date-entry';
  input.before(wrap);
  wrap.append(input);

  const picker = document.createElement('input');
  picker.type = 'date';
  picker.className = 'date-calendar';
  picker.min = min;
  picker.max = max;
  picker.value = iso || '';
  picker.tabIndex = locked ? -1 : 0;
  picker.disabled = locked;
  picker.setAttribute('aria-label', input.name === 'birthday' ? 'Choose birthday' : 'Choose date');
  wrap.append(picker);

  const showTyped = () => {
    const parsed = parseTypedDate(input.value) || parseEightDigits(input.value.replace(/\D/g, ''));
    if (!input.value.trim()) {
      input.setCustomValidity('');
      picker.value = '';
      return;
    }
    if (!parsed || parsed < min || parsed > max) {
      input.setCustomValidity('Enter a date as DD/MM/YYYY.');
      return;
    }
    input.setCustomValidity('');
    input.value = displayDate(parsed);
    picker.value = parsed;
  };

  if (locked) return;

  let typedDigits = input.value.replace(/\D/g, '');
  const formatTyped = event => {
    const parsed = parseTypedDate(input.value);
    if (parsed) {
      input.value = displayDate(parsed);
      typedDigits = input.value.replace(/\D/g, '');
      showTyped();
      return;
    }
    const deleting = String(event && event.inputType || '').startsWith('delete');
    const digits = input.value.replace(/\D/g, '').slice(0, 8);
    const removing = digits.length < typedDigits.length || deleting;
    typedDigits = digits;
    let next = digits;
    if (digits.length === 8) {
      const compact = parseEightDigits(digits);
      next = compact ? displayDate(compact) : digits.slice(0, 2) + '/' + digits.slice(2, 4) + '/' + digits.slice(4);
    } else if (digits.length > 4 || (digits.length === 4 && !removing)) {
      next = digits.slice(0, 2) + '/' + digits.slice(2, 4) + (digits.length > 4 || !removing ? '/' : '') + digits.slice(4);
    } else if (digits.length > 2 || (digits.length === 2 && !removing)) {
      next = digits.slice(0, 2) + '/' + digits.slice(2);
    }
    if (input.value !== next) input.value = next;
    if (digits.length === 8) showTyped();
    else if (!digits.length) picker.value = '';
  };
  input.addEventListener('input', formatTyped, true);
  input.addEventListener('change', showTyped);
  input.addEventListener('blur', showTyped);
  input.addEventListener('animationstart', event => {
    if (event.animationName === 'date-autofill') formatTyped(event);
  });
  picker.addEventListener('input', () => {
    if (!picker.value) return;
    input.value = displayDate(picker.value);
    input.setCustomValidity('');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function normalizeTypedDates() {
  const fields = [...document.querySelectorAll('#intake input[data-typed-date]')].filter(input => !input.readOnly);
  const invalid = fields.find(input => {
    if (!input.value.trim()) return input.required;
    const iso = parseTypedDate(input.value);
    return !iso || iso < input.min || iso > input.max;
  });
  if (invalid) {
    invalid.setCustomValidity('Enter a date as DD/MM/YYYY.');
    invalid.reportValidity();
    return false;
  }
  fields.forEach(input => {
    const iso = parseTypedDate(input.value);
    if (!iso) return;
    input.value = iso;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return true;
}

function localPhoneNumber(value, dial, example) {
  const dialDigits = String(dial || '').replace(/\D/g, '');
  const exampleDigits = String(example || '').replace(/\D/g, '');
  const compact = value.trim().replace(/[\s().-]/g, '');
  if (!compact) return value;
  let digits = compact.replace(/\D/g, '');
  let stripped = false;
  if (compact.startsWith('+') || compact.startsWith('00')) {
    digits = (compact.startsWith('+') ? compact.slice(1) : compact.slice(2)).replace(/\D/g, '');
    if (dialDigits && digits.startsWith(dialDigits)) {
      digits = digits.slice(dialDigits.length);
      stripped = true;
    } else {
      return value;
    }
  } else if (dialDigits && digits.startsWith(dialDigits) && digits.length >= dialDigits.length + 8) {
    digits = digits.slice(dialDigits.length);
    stripped = true;
  }
  if (exampleDigits.startsWith('0') && digits && !digits.startsWith('0') && (stripped || digits.length === exampleDigits.length - 1)) {
    digits = '0' + digits;
  }
  if (!stripped && digits === value.replace(/\D/g, '')) return value;
  return digits || value;
}

function cleanPhoneInput(input, select) {
  const option = select.options[select.selectedIndex];
  const next = localPhoneNumber(input.value, option.dataset.dial || '', option.dataset.example || '');
  if (next !== input.value) input.value = next;
}

function extraCountryCode(number, dial) {
  const compact = number.replace(/[\s().-]/g, '');
  if (!compact) return '';
  if (compact.startsWith('+') || compact.startsWith('00')) return 'Enter the number without the country code.';
  const digits = compact.replace(/\D/g, '');
  const dialDigits = String(dial || '').replace(/\D/g, '');
  if (dialDigits && digits.startsWith(dialDigits)) return 'Enter the number without the country code.';
  if (!digits) return 'Enter a valid phone number.';
  return '';
}

function wirePhoneGroup(group) {
  const select = group.querySelector('select');
  const input = group.querySelector('input[type="tel"]');
  const showCountry = () => {
    const option = select.options[select.selectedIndex];
    input.placeholder = option.dataset.example || '';
    select.title = option.dataset.name || '';
    cleanPhoneInput(input, select);
    input.setCustomValidity(extraCountryCode(input.value, option.dataset.dial || ''));
  };
  select.addEventListener('change', showCountry);
  input.addEventListener('input', showCountry, true);
  input.addEventListener('change', showCountry);
  input.addEventListener('blur', showCountry);
  input.addEventListener('animationstart', event => {
    if (event.animationName === 'phone-autofill') showCountry();
  });
  showCountry();
}
