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
      if (type === 'date') enhanceDateInput(input);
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
  cartTotal.value = valid ? moneyFormat.format(total) : '—';
  const cartNext = document.querySelector('#step-cart .step-next');
  if (cartNext) cartNext.hidden = cart.length === 0;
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
updateCart();

const debitDay = intake.elements.namedItem('day');
const firstDebitDate = intake.elements.namedItem('start_date');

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

function updateFirstDebitDate() {
  const match = /^(\d+)/.exec(debitDay.value);
  if (!match) {
    firstDebitDate.value = '';
    return;
  }
  const { year, month } = johannesburgDateParts();
  firstDebitDate.value = [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(Number(match[1])).padStart(2, '0')
  ].join('-');
}

debitDay.addEventListener('change', updateFirstDebitDate);
updateFirstDebitDate();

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
const acceptanceName = intake.elements.namedItem('acceptance_name');
let acceptanceEdited = false;

function updateAcceptanceName() {
  if (acceptanceEdited) return;
  acceptanceName.value = accountHolderName();
}

if (acceptanceName.value.trim() && acceptanceName.value.trim() !== accountHolderName()) {
  acceptanceEdited = true;
}
acceptanceName.addEventListener('input', () => {
  acceptanceEdited = acceptanceName.value.trim() !== accountHolderName();
});

function updatePayerStudents() {
  updateAccountHolder();
  updateAcceptanceName();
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

function enhanceDateInput(input) {
  if (input.readOnly || input.dataset.dateParts) return;
  input.dataset.dateParts = '1';
  const entry = document.createElement('span');
  entry.className = 'date-entry';
  const limits = { year: 4, month: 2, day: 2 };
  const parts = ['year', 'month', 'day'].map(name => {
    const field = document.createElement('input');
    field.type = 'text';
    field.inputMode = 'numeric';
    field.autocomplete = input.name === 'birthday' ? 'bday-' + name : 'off';
    field.placeholder = { year: 'YYYY', month: 'MM', day: 'DD' }[name];
    field.setAttribute('aria-label', name.charAt(0).toUpperCase() + name.slice(1));
    field.dataset.part = name;
    field.dataset.max = String(limits[name]);
    return field;
  });
  const separator = () => {
    const mark = document.createElement('span');
    mark.className = 'date-sep';
    mark.textContent = '/';
    mark.setAttribute('aria-hidden', 'true');
    return mark;
  };
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'date-open';
  open.setAttribute('aria-label', 'Choose date');
  open.textContent = '📅';
  input.classList.add('date-native');
  input.tabIndex = -1;
  input.before(entry);
  entry.append(parts[0], separator(), parts[1], separator(), parts[2], open, input);

  const nextPart = field => parts[parts.indexOf(field) + 1] || null;
  const previousPart = field => parts[parts.indexOf(field) - 1] || null;

  function isoFromParts() {
    const [year, month, day] = parts.map(field => field.value);
    if (!/^\d{4}$/.test(year) || !/^\d{2}$/.test(month) || !/^\d{2}$/.test(day)) return '';
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return '';
    return year + '-' + month + '-' + day;
  }

  function publish() {
    const iso = isoFromParts();
    parts.forEach(field => field.setCustomValidity(''));
    if (input.value === iso) return;
    input.value = iso;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function fillParts(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    parts[0].value = match ? match[1] : '';
    parts[1].value = match ? match[2] : '';
    parts[2].value = match ? match[3] : '';
  }

  function focusPart(field) {
    if (!field) return;
    field.focus();
    field.select();
  }

  function replacePart(field, digits) {
    if (!field) return;
    const max = Number(field.dataset.max);
    const clean = digits.replace(/\D/g, '');
    field.focus();
    field.value = clean.slice(0, max);
    field.setSelectionRange(field.value.length, field.value.length);
    publish();
    if (clean.length > max) replacePart(nextPart(field), clean.slice(max));
    else if (field.value.length === max) focusPart(nextPart(field));
  }

  parts.forEach(field => {
    field.addEventListener('keydown', event => {
      const max = Number(field.dataset.max);
      const previous = previousPart(field);
      const following = nextPart(field);
      if (event.key === 'Backspace' && field.value === '' && field.selectionStart === 0 && previous) {
        event.preventDefault();
        previous.focus();
        previous.setSelectionRange(previous.value.length, previous.value.length);
        return;
      }
      if ((event.key === 'ArrowRight' && field.selectionStart === field.value.length) || event.key === '/' || event.key === '-') {
        if (following) {
          event.preventDefault();
          focusPart(following);
        }
        return;
      }
      if (event.key === 'ArrowLeft' && field.selectionStart === 0 && previous) {
        event.preventDefault();
        previous.focus();
        previous.setSelectionRange(previous.value.length, previous.value.length);
        return;
      }
      if (!/^\d$/.test(event.key)) return;
      event.preventDefault();
      const start = field.selectionStart;
      const end = field.selectionEnd;
      const merged = field.value.slice(0, start) + event.key + field.value.slice(end);
      field.value = merged.slice(0, max);
      field.setSelectionRange(Math.min(start + 1, field.value.length), Math.min(start + 1, field.value.length));
      publish();
      if (merged.length > max && following) replacePart(following, merged.slice(max));
      else if (field.value.length === max) focusPart(following);
    });
    field.addEventListener('input', () => {
      const max = Number(field.dataset.max);
      const clean = field.value.replace(/\D/g, '');
      field.value = clean.slice(0, max);
      publish();
      if (clean.length > max) replacePart(nextPart(field), clean.slice(max));
      else if (field.value.length === max && document.activeElement === field) focusPart(nextPart(field));
    });
    field.addEventListener('paste', event => {
      const text = (event.clipboardData || window.clipboardData).getData('text');
      const digits = text.replace(/\D/g, '');
      if (!digits) return;
      event.preventDefault();
      replacePart(field, digits);
    });
    field.addEventListener('blur', () => {
      if ((field.dataset.part === 'month' || field.dataset.part === 'day') && /^\d$/.test(field.value)) {
        field.value = field.value.padStart(2, '0');
        publish();
      }
    });
  });

  open.addEventListener('click', () => {
    if (typeof input.showPicker === 'function') {
      try { input.showPicker(); } catch (error) { input.focus(); }
    } else input.focus();
  });
  input.addEventListener('input', () => {
    if (parts.includes(document.activeElement)) return;
    fillParts(input.value);
  });
  input.addEventListener('invalid', event => {
    event.preventDefault();
    const target = parts.find(field => field.value.length < Number(field.dataset.max)) || parts[0];
    target.setCustomValidity('Enter a complete date');
    target.reportValidity();
  });
  fillParts(input.value);
}

document.querySelectorAll('#intake input[type="date"]').forEach(enhanceDateInput);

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

document.querySelectorAll('.phone-inputs').forEach(group => {
  const select = group.querySelector('select');
  const input = group.querySelector('input[type="tel"]');
  const showCountry = () => {
    const option = select.options[select.selectedIndex];
    input.placeholder = option.dataset.example || '';
    select.title = option.dataset.name || '';
  };
  select.addEventListener('change', showCountry);
  showCountry();
});

const steps = [...document.querySelectorAll('.form-step')];
const tabList = document.querySelector('.form-tabs');
const tabs = [...tabList.querySelectorAll('[role="tab"]')];
const paymentRequired = ['first_name', 'surname', 'birthday', 'cell_number', 'email', 'address', 'emergency_name', 'emergency_tel_number'];
let reached = 0;

function paymentPersonComplete() {
  return paymentRequired.every(name => {
    const field = intake.elements.namedItem(name);
    return field.value.trim() !== '' && field.checkValidity();
  });
}

function reportPaymentPerson() {
  const invalid = paymentRequired
    .map(name => intake.elements.namedItem(name))
    .find(field => field.value.trim() === '' || !field.checkValidity());
  if (invalid) invalid.reportValidity();
  return !invalid;
}

const formTitle = document.querySelector('header h1');

function showStep(index) {
  const title = 'WSG Fast Form ' + (index + 1) + ' of ' + steps.length;
  formTitle.textContent = title;
  document.title = title;
  tabList.hidden = reached < 1;
  steps.forEach((step, stepIndex) => {
    const visible = stepIndex === index;
    step.hidden = !visible;
    tabs[stepIndex].setAttribute('aria-selected', visible ? 'true' : 'false');
    tabs[stepIndex].disabled = stepIndex > reached;
    tabs[stepIndex].tabIndex = visible ? 0 : -1;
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
  if (step.dataset.step === 'cart' && !updateCart()) {
    packageChoice.reportValidity();
    return;
  }
  if (step.dataset.step === 'cart' && !reportStudentEmails()) return;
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

if ((intake.hasAttribute('data-open-all') || (restoredStep === null && cart.length > 0)) && paymentPersonComplete()) {
  reached = steps.length - 1;
  showStep(reached);
} else if (restoredStep !== null && paymentPersonComplete()) {
  reached = Math.min(Math.max(restoredStep, 0), steps.length - 1);
  if (cart.length === 0 && reached > 1) reached = 1;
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
  updateFirstDebitDate();
  if (!reportPaymentPerson()) return false;
  if (!updateCart()) {
    packageChoice.reportValidity();
    return false;
  }
  if (!reportStudentEmails()) return false;
  return true;
}

function goToPreview() {
  saveDraftNow();
  if (!agreementReady()) return;
  postCartFields();
  intake.action = intake.dataset.previewUrl;
  HTMLFormElement.prototype.submit.call(intake);
}

document.querySelector('#preview-agreement').addEventListener('click', goToPreview);

intake.addEventListener('submit', event => {
  event.preventDefault();
  const last = steps[steps.length - 1];
  if (last.hidden) {
    saveDraftNow();
    const step = steps.findLast(item => !item.hidden);
    const next = step && step.querySelector('.step-next');
    if (next) next.click();
    return;
  }
  goToPreview();
});
