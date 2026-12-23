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

function typedDateIso(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  const parsed = parseTypedDate(text);
  if (parsed) return parsed;
  const digits = text.replace(/\D/g, '');
  return digits.length === 8 ? parseEightDigits(digits) : '';
}

function dateProblem(input, options) {
  const blankOk = Boolean(options && options.blankOk);
  const incompleteOk = Boolean(options && options.incompleteOk);
  const value = String(input.value || '').trim();
  if (!value) return input.required && !blankOk ? 'Enter a date as DD/MM/YYYY.' : '';
  const iso = typedDateIso(value);
  if (!iso) {
    const digits = value.replace(/\D/g, '');
    if (incompleteOk && digits.length < 8) return '';
    return 'Enter a date as DD/MM/YYYY.';
  }
  if ((input.min && iso < input.min) || (input.max && iso > input.max)) {
    return 'Enter a date between ' + displayDate(input.min) + ' and ' + displayDate(input.max) + '.';
  }
  return '';
}

function dateErrorNode(input) {
  const wrap = input.closest('.date-entry') || input;
  const host = wrap.parentElement;
  let error = host.querySelector(':scope > .date-error');
  if (!error) {
    error = document.createElement('p');
    error.className = 'date-error';
    error.hidden = true;
    error.setAttribute('role', 'alert');
    wrap.after(error);
  }
  return error;
}

function showDateError(input, message) {
  const error = dateErrorNode(input);
  error.textContent = message || '';
  error.hidden = !message;
  input.setCustomValidity(message || '');
  input.setAttribute('aria-invalid', message ? 'true' : 'false');
}

function refreshDateError(input, incompleteOk) {
  showDateError(input, dateProblem(input, { blankOk: incompleteOk, incompleteOk }));
}

function reportDateField(input, focus) {
  const message = dateProblem(input, { blankOk: !input.required, incompleteOk: false });
  showDateError(input, message);
  if (!message) return true;
  if (focus !== false) input.focus();
  return false;
}

function reportTypedDates(root) {
  const scope = root || document.querySelector('#intake') || document;
  const fields = [...scope.querySelectorAll('input[data-typed-date]')].filter(input => !input.readOnly);
  let invalid = null;
  fields.forEach(input => {
    if (!reportDateField(input, false) && !invalid) invalid = input;
  });
  return invalid;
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

  const pickerWrap = document.createElement('span');
  pickerWrap.className = 'date-calendar-wrap';
  const pickerButton = document.createElement('button');
  pickerButton.type = 'button';
  pickerButton.className = 'date-calendar-button';
  pickerButton.disabled = locked;
  pickerButton.setAttribute('aria-label', input.name === 'birthday' ? 'Choose birthday' : 'Choose date');
  pickerButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.5" y="5" width="17" height="15.5" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  const picker = document.createElement('input');
  picker.type = 'date';
  picker.className = 'date-calendar';
  picker.min = min;
  picker.max = max;
  picker.value = iso || '';
  picker.tabIndex = -1;
  picker.disabled = locked;
  picker.setAttribute('aria-hidden', 'true');
  pickerWrap.append(pickerButton, picker);
  wrap.append(pickerWrap);
  pickerButton.addEventListener('click', () => {
    if (picker.disabled) return;
    if (typeof picker.showPicker === 'function') {
      try {
        picker.showPicker();
        return;
      } catch (error) {}
    }
    picker.focus();
    picker.click();
  });

  const showTyped = () => {
    const parsed = typedDateIso(input.value);
    if (!input.value.trim()) {
      refreshDateError(input, false);
      picker.value = '';
      return;
    }
    refreshDateError(input, false);
    if (!parsed || parsed < min || parsed > max) return;
    input.value = displayDate(parsed);
    picker.value = parsed;
  };

  if (locked) return;
  if (input.value.trim()) showTyped();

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
    if (digits.length === 8 || parseTypedDate(input.value)) showTyped();
    else {
      showDateError(input, '');
      if (!digits.length) picker.value = '';
    }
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
    showDateError(input, '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function rewriteTypedDatesToIso() {
  const fields = [...document.querySelectorAll('#intake input[data-typed-date]')].filter(input => !input.readOnly);
  fields.forEach(input => {
    const iso = typedDateIso(input.value);
    if (!iso) return;
    input.value = iso;
  });
}

function normalizeTypedDates() {
  const invalid = reportTypedDates();
  if (invalid) {
    invalid.focus();
    return false;
  }
  rewriteTypedDatesToIso();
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
