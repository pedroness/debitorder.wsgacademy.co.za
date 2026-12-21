const intake = document.querySelector('#intake');
const packageChoice = intake.elements.namedItem('package_choice');
const packageQty = intake.elements.namedItem('package_qty');
const addPackage = document.querySelector('#add-package');
const cartLines = document.querySelector('#cart-lines');
const cartTotal = document.querySelector('#cart-total');
const moneyFormat = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const cart = [];
const restoredCart = document.getElementById('restored-cart');
if (restoredCart) {
  JSON.parse(restoredCart.textContent).forEach(row => {
    if (row && row.id) cart.push({ ...blankStudent(), ...row, linked: false, open: false });
  });
}

const DRAFT_COOKIE = 'wsg_draft';
const DRAFT_MAX_AGE = 60 * 60 * 24 * 30;
let draftReady = false;
let draftTimer = 0;
let restoredStep = null;

function readDraft() {
  const pair = document.cookie.split('; ').map(part => part.split('=')).find(([key]) => key === DRAFT_COOKIE);
  if (!pair) return null;
  const encoded = pair.slice(1).join('=');
  try {
    return JSON.parse(decodeURIComponent(encoded));
  } catch (error) {
    try {
      return JSON.parse(encoded);
    } catch (again) {
      return null;
    }
  }
}

function writeDraft(payload) {
  const value = encodeURIComponent(JSON.stringify(payload));
  if (value.length > 3800) return;
  document.cookie = DRAFT_COOKIE + '=' + value + '; Max-Age=' + DRAFT_MAX_AGE + '; Path=/; SameSite=Lax';
}

function collectDraft() {
  const fields = {};
  [...intake.elements].forEach(field => {
    if (!field.name || field.name === 'csrfmiddlewaretoken' || field.name.startsWith('cart_')) return;
    if (field.name === 'contract_date' || field.name === 'start_date' || field.name === 'signature') return;
    fields[field.name] = field.value;
  });
  return {
    fields,
    cart: cart.map(seat => ({
      id: seat.id,
      firstName: seat.firstName,
      surname: seat.surname,
      birthday: seat.birthday,
      cellCountry: seat.cellCountry,
      cellNumber: seat.cellNumber,
      email: seat.email,
      linked: Boolean(seat.linked)
    })),
    step: reached
  };
}

function scheduleSave() {
  if (!draftReady) return;
  window.clearTimeout(draftTimer);
  draftTimer = window.setTimeout(saveDraftNow, 300);
}

function saveDraftNow() {
  if (!draftReady) return;
  window.clearTimeout(draftTimer);
  writeDraft(collectDraft());
}

function applyDraft() {
  if (intake.hasAttribute('data-open-all')) return;
  const draft = readDraft();
  if (!draft || typeof draft.fields !== 'object' || draft.fields === null) return;
  Object.entries(draft.fields).forEach(([name, value]) => {
    if (typeof value !== 'string' || name === 'contract_date' || name === 'start_date' || name === 'signature') return;
    const field = intake.elements.namedItem(name);
    if (!field || !('value' in field)) return;
    if (field.tagName === 'SELECT' && ![...field.options].some(option => option.value === value)) return;
    field.value = value;
  });
  if (Array.isArray(draft.cart)) {
    const seats = [];
    draft.cart.forEach(row => {
      if (!row || !row.id || !packageOption(row.id)) return;
      seats.push({
        ...blankStudent(),
        id: row.id,
        firstName: typeof row.firstName === 'string' ? row.firstName : '',
        surname: typeof row.surname === 'string' ? row.surname : '',
        birthday: typeof row.birthday === 'string' ? row.birthday : '',
        cellCountry: typeof row.cellCountry === 'string' ? row.cellCountry : 'ZA',
        cellNumber: typeof row.cellNumber === 'string' ? row.cellNumber : '',
        email: typeof row.email === 'string' ? row.email : '',
        linked: Boolean(row.linked),
        open: false
      });
    });
    cart.splice(0, cart.length, ...seats);
  }
  if (Number.isInteger(draft.step)) restoredStep = draft.step;
}

applyDraft();

function blankStudent() {
  return {
    firstName: '',
    surname: '',
    birthday: '',
    cellCountry: 'ZA',
    cellNumber: '',
    email: '',
    linked: false,
    open: false
  };
}

function paymentPerson() {
  return {
    firstName: intake.elements.namedItem('first_name').value.trim(),
    surname: intake.elements.namedItem('surname').value.trim(),
    birthday: intake.elements.namedItem('birthday').value,
    cellCountry: intake.elements.namedItem('cell_country').value || 'ZA',
    cellNumber: intake.elements.namedItem('cell_number').value.trim(),
    email: intake.elements.namedItem('email').value.trim()
  };
}

function studentName(seat) {
  return [seat.firstName, seat.surname].map(name => name.trim()).filter(Boolean).join(' ');
}

function seatHasDetails(seat) {
  return [seat.firstName, seat.surname, seat.birthday, seat.cellNumber, seat.email].some(value => value.trim() !== '');
}

function packageOption(id) {
  return [...packageChoice.options].find(item => item.value === id);
}

function syncLinkedStudents() {
  const person = paymentPerson();
  let changed = false;
  cart.forEach(seat => {
    if (!seat.linked) return;
    Object.assign(seat, person);
    changed = true;
  });
  if (changed) updateCart();
}

function updateCart() {
  packageChoice.setCustomValidity('');
  let total = 0;
  let valid = true;
  cartLines.replaceChildren();

  if (cart.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'cart-empty';
    empty.textContent = 'No packages added.';
    cartLines.append(empty);
  }

  cart.forEach(seat => {
    const option = packageOption(seat.id);
    const price = option ? Number(option.dataset.monthlyPrice) : NaN;
    const lineValid = Number.isSafeInteger(price);
    if (!lineValid) {
      valid = false;
      return;
    }
    total += price;
    const name = studentName(seat);
    const title = option.dataset.label + (name ? ' (' + name + ')' : '');

    const item = document.createElement('li');
    const label = document.createElement('span');
    label.className = 'cart-student';
    label.textContent = title;
    const amount = document.createElement('span');
    amount.textContent = moneyFormat.format(price);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'cart-edit-toggle';
    const detailsLabel = seatHasDetails(seat) ? 'Change Student Details' : 'Add Student Details';
    edit.textContent = seat.open ? 'Done' : detailsLabel;
    edit.setAttribute('aria-label', (seat.open ? 'Done editing ' : detailsLabel + ' for ') + option.dataset.label);
    edit.addEventListener('click', () => {
      if (seat.open) {
        const email = editor.querySelector('input[type="email"]');
        if (email && email.value.trim() && !email.checkValidity()) {
          email.reportValidity();
          return;
        }
      }
      seat.open = !seat.open;
      updateCart();
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + title);
    remove.addEventListener('click', () => {
      cart.splice(cart.indexOf(seat), 1);
      updateCart();
    });
    item.append(label, amount, edit, remove);

    const editor = document.createElement('div');
    editor.className = 'cart-student-edit' + (seat.open ? ' is-open' : '');
    editor.append(
      studentField('First name', 'text', seat.firstName, value => { seat.firstName = value; }),
      studentField('Surname', 'text', seat.surname, value => { seat.surname = value; }),
      studentField('Birthday', 'date', seat.birthday, value => { seat.birthday = value; }),
      studentPhone(seat),
      studentField('Email', 'email', seat.email, value => { seat.email = value; })
    );
    editor.querySelectorAll('input, select').forEach(control => {
      control.addEventListener('input', () => {
        seat.linked = false;
        label.textContent = option.dataset.label + (studentName(seat) ? ' (' + studentName(seat) + ')' : '');
      });
    });
    item.append(editor);
    cartLines.append(item);
    item.querySelectorAll('input[type="date"]').forEach(prepareDateInput);

    function studentField(caption, type, value, write) {
      const field = document.createElement('label');
      field.append(caption);
      const input = document.createElement('input');
      input.type = type;
      input.value = value;
      if (type === 'email') {
        input.pattern = '[^@\\s]+@[^@\\s]+\\.[^@\\s]{2,}';
        input.title = 'Enter a valid email address.';
      }
      input.addEventListener('input', () => write(input.value));
      field.append(input);
      return field;
    }

    function studentPhone(current) {
      const field = document.createElement('div');
      field.className = 'phone-field';
      const phoneLabel = document.createElement('label');
      phoneLabel.append('Cellphone');
      const inputs = document.createElement('span');
      inputs.className = 'phone-inputs';
      const select = intake.elements.namedItem('cell_country').cloneNode(true);
      select.removeAttribute('name');
      select.value = current.cellCountry || 'ZA';
      select.setAttribute('aria-label', 'Student cellphone country');
      const number = document.createElement('input');
      number.type = 'tel';
      number.value = current.cellNumber;
      number.placeholder = select.options[select.selectedIndex].dataset.example || '';
      number.setAttribute('aria-label', 'Student cellphone number');
      select.addEventListener('change', () => {
        current.cellCountry = select.value;
        const option = select.options[select.selectedIndex];
        number.placeholder = option.dataset.example || '';
        select.title = option.dataset.name || '';
      });
      select.title = select.options[select.selectedIndex].dataset.name || '';
      number.addEventListener('input', () => { current.cellNumber = number.value; });
      inputs.append(select, number);
      wirePhoneGroup(inputs);
      phoneLabel.append(inputs);
      field.append(phoneLabel);
      return field;
    }
  });

  if (valid && total === 0) packageChoice.setCustomValidity('Add at least one package.');
  if (valid && !Number.isSafeInteger(total)) {
    packageChoice.setCustomValidity('Enter a smaller total quantity.');
    valid = false;
  }
  const shownTotal = paymentType() === 'upfront' ? total * 3 : total;
  cartTotal.value = valid ? moneyFormat.format(shownTotal) : '—';
  const totalLabel = document.querySelector('#cart-total-label');
  if (totalLabel) totalLabel.textContent = paymentType() === 'upfront' ? '3 months upfront total' : 'Monthly debit total';
  const packagePrompt = document.querySelector('#package-prompt');
  if (packagePrompt) packagePrompt.hidden = cart.length > 0;
  syncPaymentChoice();
  scheduleSave();
  return valid && cart.length > 0 && total > 0;
}

function addSelectedPackage() {
  const quantity = Number(packageQty.value);
  const validQty = packageQty.value.trim() !== '' && Number.isSafeInteger(quantity) && quantity >= 1;
  if (!validQty) {
    packageQty.setCustomValidity('Enter a whole quantity of 1 or more.');
    packageQty.reportValidity();
    return;
  }
  packageQty.setCustomValidity('');
  if (cart.length + quantity > 99) {
    packageQty.setCustomValidity('Enter a smaller quantity.');
    packageQty.reportValidity();
    return;
  }
  const option = packageOption(packageChoice.value);
  const alreadyAdded = cart.some(seat => seat.id === packageChoice.value);
  for (let index = 0; index < quantity; index += 1) {
    const seat = blankStudent();
    seat.id = option.value;
    if (!alreadyAdded && index === 0) Object.assign(seat, paymentPerson(), { linked: true });
    cart.push(seat);
  }
  packageQty.value = '1';
  updateCart();
}

addPackage.addEventListener('click', addSelectedPackage);
packageQty.addEventListener('input', () => packageQty.setCustomValidity(''));
packageQty.addEventListener('keydown', event => {
  if (event.key === 'Enter') {
    event.preventDefault();
    addSelectedPackage();
  }
});
window.addEventListener('pageshow', updateCart);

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

const bank = intake.elements.namedItem('bank');
const branch = intake.elements.namedItem('branch');
const knownBranchCodes = new Set(
  [...bank.options].map(option => option.dataset.branchCode).filter(Boolean)
);

function applyBranchCode() {
  const code = bank.options[bank.selectedIndex].dataset.branchCode || '';
  if (code) {
    branch.value = code;
    return;
  }
  if (knownBranchCodes.has(branch.value.trim())) branch.value = '';
}

bank.addEventListener('change', applyBranchCode);
if (bank.value && !branch.value.trim()) applyBranchCode();

const firstName = intake.elements.namedItem('first_name');
const surname = intake.elements.namedItem('surname');
const accountHolder = intake.elements.namedItem('holder');
let accountHolderEdited = false;

function accountHolderName() {
  return [firstName.value, surname.value].map(name => name.trim()).filter(Boolean).join(' ');
}

function updateAccountHolder() {
  if (accountHolderEdited) return;
  accountHolder.value = accountHolderName();
}

if (accountHolder.value.trim() && accountHolder.value.trim() !== accountHolderName()) {
  accountHolderEdited = true;
}
accountHolder.addEventListener('input', () => {
  accountHolderEdited = accountHolder.value.trim() !== accountHolderName();
});
const acceptanceNames = [...intake.querySelectorAll('[name="acceptance_name"]')];
let acceptanceEdited = false;

function acceptanceValue() {
  const field = acceptanceNames.find(item => !item.disabled) || acceptanceNames[0];
  return field ? field.value : '';
}

function updateAcceptanceName() {
  if (acceptanceEdited) return;
  acceptanceNames.forEach(field => { field.value = accountHolderName(); });
}

if (acceptanceValue().trim() && acceptanceValue().trim() !== accountHolderName()) {
  acceptanceEdited = true;
}
acceptanceNames.forEach(field => {
  field.addEventListener('input', () => {
    acceptanceEdited = field.value.trim() !== accountHolderName();
    acceptanceNames.forEach(other => { if (other !== field) other.value = field.value; });
  });
});

function updatePaymentReference() {
  const reference = document.querySelector('#payment-reference');
  if (reference) reference.textContent = accountHolderName().replace(/\s+/g, '') || 'your full name, no spaces';
}

function updatePayerStudents() {
  updateAccountHolder();
  updateAcceptanceName();
  updatePaymentReference();
  syncLinkedStudents();
}
firstName.addEventListener('input', updatePayerStudents);
surname.addEventListener('input', updatePayerStudents);
['birthday', 'cell_number', 'email'].forEach(name => {
  intake.elements.namedItem(name).addEventListener('input', syncLinkedStudents);
});
intake.elements.namedItem('cell_country').addEventListener('change', syncLinkedStudents);

const signedAt = intake.elements.namedItem('signed_at');
let signingLocationEdited = signedAt.value.trim() !== '';
let locationPrompted = false;

signedAt.addEventListener('input', () => {
  signingLocationEdited = true;
});

function requestSigningLocation(force) {
  if (signedAt.dataset.locating === '1') return;
  if (!force && (locationPrompted || signingLocationEdited || signedAt.value.trim())) return;
  if (!navigator.geolocation) return;
  locationPrompted = true;
  signedAt.dataset.locating = '1';
  navigator.geolocation.getCurrentPosition(position => {
    const { latitude, longitude } = position.coords;
    const url = '/address/here/?lat=' + encodeURIComponent(latitude) + '&lon=' + encodeURIComponent(longitude);
    fetch(url)
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        const place = data && data.address ? data.address : '';
        if (!place) return;
        if (force || (!signingLocationEdited && !signedAt.value.trim())) {
          signingLocationEdited = false;
          signedAt.value = place;
          signedAt.dispatchEvent(new Event('input', { bubbles: true }));
        }
      })
      .catch(() => {})
      .finally(() => { signedAt.dataset.locating = ''; });
  }, () => { signedAt.dataset.locating = ''; }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 });
}

signedAt.addEventListener('focus', () => requestSigningLocation(false));

['contract_date', 'reference'].forEach(name => {
  const input = intake.elements.namedItem(name);
  const value = input.value;
  const restore = () => { input.value = value; };
  input.addEventListener('beforeinput', event => event.preventDefault());
  input.addEventListener('input', restore);
  input.addEventListener('change', restore);
});

function isoDate(year, month, day) {
  return String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0');
}

function parseTypedDate(text) {
  const value = text.trim();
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

function displayDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  return match ? match[3] + '/' + match[2] + '/' + match[1] : '';
}

function prepareDateInput(input) {
  if (!input.isConnected || input.dataset.typedDate || input.readOnly) return;
  const today = johannesburgDateParts();
  const max = isoDate(today.year, today.month, today.day);
  const min = isoDate(today.year - 100, today.month, today.day);
  const raw = input.value || input.getAttribute('value') || '';
  const iso = parseTypedDate(raw);
  input.type = 'text';
  input.dataset.typedDate = '1';
  input.placeholder = 'DD/MM/YYYY';
  input.inputMode = 'numeric';
  input.autocomplete = input.name === 'birthday' ? 'bday' : 'off';
  input.title = 'Type the date as DD/MM/YYYY, or choose it from the calendar.';
  input.min = min;
  input.max = max;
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
  picker.tabIndex = 0;
  picker.setAttribute('aria-label', input.name === 'birthday' ? 'Choose birthday' : 'Choose date');
  wrap.append(picker);

  const showTyped = () => {
    const parsed = parseTypedDate(input.value);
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
  input.addEventListener('change', showTyped);
  picker.addEventListener('input', () => {
    if (!picker.value) return;
    input.value = displayDate(picker.value);
    input.setCustomValidity('');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function normalizeTypedDates() {
  const fields = [...document.querySelectorAll('#intake input[data-typed-date]')];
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

document.querySelectorAll('#intake input[type="date"]').forEach(prepareDateInput);

const addressField = intake.elements.namedItem('address');
const addressSuggestions = document.querySelector('#address-suggestions');
let addressTimer = 0;

function hideAddressSuggestions() {
  addressSuggestions.hidden = true;
  addressSuggestions.replaceChildren();
  addressField.setAttribute('aria-expanded', 'false');
}

function showAddressSuggestions(results) {
  addressSuggestions.replaceChildren();
  if (!results.length) {
    hideAddressSuggestions();
    return;
  }
  results.forEach(label => {
    const option = document.createElement('button');
    option.type = 'button';
    option.setAttribute('role', 'option');
    option.textContent = label;
    option.addEventListener('mousedown', event => event.preventDefault());
    option.addEventListener('click', () => {
      addressField.value = label;
      addressField.dispatchEvent(new Event('input', { bubbles: true }));
      hideAddressSuggestions();
      addressField.focus();
    });
    addressSuggestions.append(option);
  });
  addressSuggestions.hidden = false;
  addressField.setAttribute('aria-expanded', 'true');
}

addressField.addEventListener('input', () => {
  window.clearTimeout(addressTimer);
  const query = addressField.value.trim();
  if (query.length < 3) {
    hideAddressSuggestions();
    return;
  }
  addressTimer = window.setTimeout(() => {
    fetch('/address/?q=' + encodeURIComponent(query), { headers: { Accept: 'application/json' } })
      .then(response => response.ok ? response.json() : { results: [] })
      .then(data => {
        if (addressField.value.trim() !== query) return;
        showAddressSuggestions(Array.isArray(data.results) ? data.results : []);
      })
      .catch(() => hideAddressSuggestions());
  }, 250);
});

addressField.addEventListener('keydown', event => {
  if (event.key === 'Escape') hideAddressSuggestions();
});

addressField.addEventListener('blur', () => {
  window.setTimeout(hideAddressSuggestions, 200);
});

document.querySelectorAll('.phone-inputs').forEach(wirePhoneGroup);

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
    input.setCustomValidity(extraCountryCode(input.value, option.dataset.dial || ''));
  };
  select.addEventListener('change', showCountry);
  input.addEventListener('input', showCountry);
  showCountry();
}

function reportPhoneNumbers(root) {
  const inputs = () => [...(root || document).querySelectorAll('.phone-inputs input[type="tel"]')];
  const invalid = inputs().find(input => {
    const select = input.closest('.phone-inputs').querySelector('select');
    const dial = select.options[select.selectedIndex].dataset.dial || '';
    input.setCustomValidity(extraCountryCode(input.value, dial));
    return !input.checkValidity();
  });
  if (!invalid) return true;
  const editor = invalid.closest('.cart-student-edit');
  if (editor && !editor.classList.contains('is-open')) {
    const seatIndex = [...cartLines.children].indexOf(invalid.closest('li'));
    if (cart[seatIndex]) {
      cart[seatIndex].open = true;
      updateCart();
    }
  }
  const field = inputs().find(input => !input.checkValidity());
  if (field) field.reportValidity();
  return false;
}

const steps = [...document.querySelectorAll('.form-step')];
const tabList = document.querySelector('.form-tabs');
const tabs = [...tabList.querySelectorAll('[role="tab"]')];
const paymentRequired = ['first_name', 'surname', 'birthday', 'cell_number', 'email', 'address', 'emergency_name', 'emergency_tel_number'];
let reached = 0;

function paymentType() {
  const checked = intake.querySelector('input[name="payment_type"]:checked');
  return checked ? checked.value : '';
}

function isUpfront() {
  return paymentType() === 'upfront';
}

function visibleSteps() {
  return steps.filter(step => !(isUpfront() && step.dataset.step === 'debit'));
}

function syncPaymentChoice() {
  const upfront = isUpfront();
  const note = document.querySelector('#payment-note');
  if (note) {
    note.hidden = !paymentType();
    note.textContent = upfront
      ? '3 months upfront includes the liability section. Bank details and the debit-order mandate are left out.'
      : 'Debit order includes the bank details step and the mandate.';
  }
  const finish = document.querySelector('#upfront-finish');
  if (finish) finish.hidden = !(upfront && cart.length > 0);
  const cartNext = document.querySelector('#step-cart .step-next');
  if (cartNext) cartNext.hidden = cart.length === 0 || upfront;
  const debitTab = document.querySelector('#tab-debit');
  if (debitTab) debitTab.hidden = upfront;
  document.querySelectorAll('#step-debit input, #step-debit select, #step-debit button').forEach(field => {
    field.disabled = upfront;
  });
  acceptanceNames.forEach(field => {
    const onUpfront = Boolean(field.closest('#upfront-finish'));
    field.disabled = onUpfront ? !upfront : upfront;
  });
  if (upfront && cart.length > 0) {
    updateAcceptanceName();
    requestSigningLocation(false);
  }
  const debitIndex = steps.findIndex(step => step.dataset.step === 'debit');
  if (upfront && debitIndex >= 0 && reached >= debitIndex) reached = Math.max(0, debitIndex - 1);
  if (upfront && steps[debitIndex] && !steps[debitIndex].hidden) showStep(steps.findIndex(step => step.dataset.step === 'cart'));
}

function paymentPersonComplete() {
  return paymentRequired.every(name => {
    const field = intake.elements.namedItem(name);
    return field.value.trim() !== '' && field.checkValidity();
  });
}

function reportPaymentPerson() {
  if (!reportPhoneNumbers(document.querySelector('#step-payment'))) return false;
  const invalid = paymentRequired
    .map(name => intake.elements.namedItem(name))
    .find(field => field.value.trim() === '' || !field.checkValidity());
  if (invalid) invalid.reportValidity();
  return !invalid;
}

const formTitle = document.querySelector('header h1');

function showStep(index) {
  const visible = visibleSteps();
  if (!visible.includes(steps[index])) {
    index = steps.indexOf(visible[visible.length - 1] || steps[0]);
  }
  const position = visible.indexOf(steps[index]);
  const title = 'WSG Fast Form ' + (position + 1) + ' of ' + visible.length;
  formTitle.textContent = title;
  document.title = title;
  tabList.hidden = reached < 1;
  steps.forEach((step, stepIndex) => {
    const onScreen = stepIndex === index;
    step.hidden = !onScreen;
    tabs[stepIndex].setAttribute('aria-selected', onScreen ? 'true' : 'false');
    tabs[stepIndex].disabled = stepIndex > reached || (isUpfront() && step.dataset.step === 'debit');
    tabs[stepIndex].tabIndex = onScreen ? 0 : -1;
  });
  if (steps[index] && steps[index].dataset.step === 'debit') updateAcceptanceName();
  scheduleSave();
}

function reportStudentEmails() {
  const emails = () => [...cartLines.querySelectorAll('input[type="email"]')];
  const invalid = emails().find(input => input.value.trim() !== '' && !input.checkValidity());
  if (!invalid) return true;
  const seatIndex = [...cartLines.children].indexOf(invalid.closest('li'));
  const cartStep = steps.findIndex(step => step.dataset.step === 'cart');
  if (cartStep >= 0 && steps[cartStep].hidden) showStep(cartStep);
  if (cart[seatIndex] && !cart[seatIndex].open) {
    cart[seatIndex].open = true;
    updateCart();
  }
  const field = emails().find(input => input.value.trim() !== '' && !input.checkValidity());
  if (field) field.reportValidity();
  return false;
}

function advance(step) {
  if (step.dataset.step === 'payment' && !reportPaymentPerson()) return;
  if (step.dataset.step === 'paytype' && !paymentType()) {
    const choice = intake.querySelector('input[name="payment_type"]');
    if (choice) choice.reportValidity();
    return;
  }
  if (step.dataset.step === 'cart' && !updateCart()) {
    packageChoice.reportValidity();
    return;
  }
  if (step.dataset.step === 'cart' && !reportPhoneNumbers(document.querySelector('#step-cart'))) return;
  if (step.dataset.step === 'cart' && !reportStudentEmails()) return;
  if (step.dataset.step === 'cart' && isUpfront()) {
    goToPreview();
    return;
  }
  const index = steps.indexOf(step);
  const openingDebit = steps[index + 1] && steps[index + 1].dataset.step === 'debit';
  if (openingDebit) requestSigningLocation(false);
  reached = Math.max(reached, index + 1);
  showStep(index + 1);
  if (!tabList.hidden) tabList.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (openingDebit) return;
  const focusable = steps[index + 1].querySelector('input, select, button');
  if (focusable) focusable.focus();
}

steps.forEach(step => {
  const next = step.querySelector('.step-next');
  if (next) next.addEventListener('click', () => advance(step));
});

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => {
    if (index > reached) return;
    if (steps[index].dataset.step === 'debit') requestSigningLocation(false);
    showStep(index);
  });
});

intake.querySelectorAll('input[name="payment_type"]').forEach(choice => {
  choice.addEventListener('change', () => {
    syncPaymentChoice();
    updateCart();
    const current = steps.findIndex(step => !step.hidden);
    if (current >= 0) showStep(current);
  });
});
syncPaymentChoice();
updateCart();
updatePaymentReference();

if ((intake.hasAttribute('data-open-all') || (restoredStep === null && cart.length > 0)) && paymentPersonComplete()) {
  reached = steps.length - 1;
  showStep(reached);
} else if (restoredStep !== null && paymentPersonComplete()) {
  reached = Math.min(Math.max(restoredStep, 0), steps.length - 1);
  const cartIndex = steps.findIndex(step => step.dataset.step === 'cart');
  if (cart.length === 0 && reached > cartIndex) reached = cartIndex;
  showStep(reached);
} else {
  showStep(0);
}

draftReady = true;
intake.addEventListener('input', scheduleSave);
intake.addEventListener('change', scheduleSave);

function postCartFields() {
  intake.querySelectorAll('[data-cart-item]').forEach(node => node.remove());
  const postedSeats = [
    ['cart_package', seat => seat.id],
    ['cart_first', seat => seat.firstName],
    ['cart_surname', seat => seat.surname],
    ['cart_birthday', seat => seat.birthday],
    ['cart_cell_country', seat => seat.cellCountry],
    ['cart_cell_number', seat => seat.cellNumber],
    ['cart_email', seat => seat.email]
  ];
  cart.forEach(seat => {
    postedSeats.forEach(([name, read]) => {
      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = name;
      input.value = read(seat);
      input.dataset.cartItem = '';
      intake.append(input);
    });
  });
}

function agreementReady() {
  if (!reportPaymentPerson()) return false;
  if (!updateCart()) {
    packageChoice.reportValidity();
    return false;
  }
  if (!reportPhoneNumbers()) return false;
  if (!reportStudentEmails()) return false;
  return true;
}

function goToPreview() {
  saveDraftNow();
  if (!normalizeTypedDates()) return;
  if (!agreementReady()) return;
  postCartFields();
  intake.action = intake.dataset.previewUrl;
  HTMLFormElement.prototype.submit.call(intake);
}

document.querySelectorAll('.preview-agreement').forEach(button => {
  button.addEventListener('click', goToPreview);
});

intake.addEventListener('submit', event => {
  event.preventDefault();
  const open = visibleSteps();
  const last = open[open.length - 1];
  if (last.hidden) {
    saveDraftNow();
    const step = open.findLast(item => !item.hidden);
    const next = step && step.querySelector('.step-next');
    if (next && !next.hidden) next.click();
    else goToPreview();
    return;
  }
  goToPreview();
});
