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
  const packagePrompt = document.querySelector('#package-prompt');
  if (packagePrompt) packagePrompt.hidden = cart.length > 0;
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
const DATE_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let dateFieldCount = 0;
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
  dateFieldCount += 1;

  const label = input.closest('label');
  const captionText = label
    ? [...label.childNodes].filter(node => node.nodeType === Node.TEXT_NODE).map(node => node.textContent).join('').trim()
    : 'Date';
  const field = document.createElement('span');
  field.className = 'date-field';
  const caption = document.createElement('span');
  caption.className = 'date-caption';
  caption.id = 'date-caption-' + dateFieldCount;
  caption.textContent = captionText || 'Date';
  const wheels = document.createElement('span');
  wheels.className = 'date-wheels';
  field.append(caption, wheels);
  input.classList.add('date-native');
  input.tabIndex = -1;
  wheels.append(input);
  if (label && label.parentNode) label.replaceWith(field);
  else if (label) {
    label.classList.add('date-field');
    label.replaceChildren(caption, wheels);
    label.addEventListener('click', event => {
      if (!event.target.closest('button')) event.preventDefault();
    });
  } else if (input.parentNode) input.replaceWith(field);
  const error = document.createElement('span');
  error.className = 'form-error';
  error.hidden = true;
  error.textContent = 'Enter a complete date';
  wheels.after(error);

  const today = johannesburgDateParts();
  let earliestYear = today.year - 100;
  let latestYear = today.year;

  function parseIso(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
    return { year, month, day };
  }

  const parsed = parseIso(input.value);
  if (parsed && parsed.year < earliestYear) earliestYear = parsed.year;
  if (parsed && parsed.year > latestYear) latestYear = parsed.year;
  const years = [];
  for (let year = latestYear; year >= earliestYear; year -= 1) years.push(year);

  let chosen = parsed;
  let touched = Boolean(parsed);
  if (!chosen) {
    const fallback = new Date(Date.UTC(today.year - 18, today.month - 1, today.day));
    chosen = {
      year: fallback.getUTCFullYear(),
      month: fallback.getUTCMonth() + 1,
      day: fallback.getUTCDate()
    };
  }

  const columns = {};
  let listen = false;

  function daysInMonth(year, month) {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function pad(number) {
    return String(number).padStart(2, '0');
  }

  function makeColumn(name, title) {
    const column = document.createElement('span');
    column.className = 'date-wheel';
    const heading = document.createElement('span');
    heading.className = 'date-wheel-label';
    heading.textContent = title;
    const view = document.createElement('span');
    view.className = 'date-wheel-view';
    const list = document.createElement('span');
    list.className = 'date-wheel-list';
    list.tabIndex = 0;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-labelledby', caption.id);
    list.setAttribute('aria-label', caption.textContent + ' ' + title);
    const highlight = document.createElement('span');
    highlight.className = 'date-wheel-highlight';
    highlight.setAttribute('aria-hidden', 'true');
    view.append(list, highlight);
    column.append(heading, view);
    columns[name] = { list, value: null, timer: 0, aligning: false };
    return column;
  }

  wheels.insertBefore(makeColumn('day', 'Day'), input);
  wheels.insertBefore(makeColumn('month', 'Month'), input);
  wheels.insertBefore(makeColumn('year', 'Year'), input);

  function publish() {
    if (!touched) return;
    const iso = String(chosen.year) + '-' + pad(chosen.month) + '-' + pad(chosen.day);
    error.hidden = true;
    columns.day.list.removeAttribute('aria-invalid');
    if (input.value === iso) return;
    input.value = iso;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function markSelected(name) {
    const column = columns[name];
    [...column.list.children].forEach(option => {
      if (!option.dataset.value) return;
      const selected = Number(option.dataset.value) === column.value;
      option.classList.toggle('is-selected', selected);
      option.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
  }

  function optionTop(list, value) {
    const option = [...list.children].find(item => Number(item.dataset.value) === Number(value));
    if (!option) return 0;
    return option.offsetTop - (list.clientHeight - option.offsetHeight) / 2;
  }

  function alignColumn(name) {
    const column = columns[name];
    window.clearTimeout(column.timer);
    const list = column.list;
    if (!list.clientHeight) return;
    column.aligning = true;
    list.scrollTo({ top: Math.max(0, optionTop(list, column.value)), behavior: 'auto' });
    window.setTimeout(() => { column.aligning = false; }, 80);
  }

  function fillColumn(name, items, selected) {
    const column = columns[name];
    column.value = selected;
    const list = column.list;
    list.replaceChildren();
    const spacer = () => {
      const node = document.createElement('span');
      node.className = 'date-wheel-spacer';
      node.setAttribute('aria-hidden', 'true');
      return node;
    };
    list.append(spacer());
    items.forEach(item => {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'date-wheel-option';
      option.tabIndex = -1;
      option.setAttribute('role', 'option');
      option.dataset.value = String(item.value);
      option.textContent = item.label;
      option.setAttribute('aria-selected', item.value === selected ? 'true' : 'false');
      if (item.value === selected) option.classList.add('is-selected');
      option.addEventListener('click', () => selectValue(name, item.value));
      list.append(option);
    });
    list.append(spacer());
  }

  function rebuildDays() {
    const count = daysInMonth(chosen.year, chosen.month);
    if (chosen.day > count) chosen.day = count;
    const items = [];
    for (let day = 1; day <= count; day += 1) items.push({ value: day, label: String(day) });
    fillColumn('day', items, chosen.day);
  }

  function selectValue(name, value) {
    listen = true;
    touched = true;
    chosen[name] = value;
    columns[name].value = value;
    if (name !== 'day') rebuildDays();
    markSelected(name);
    alignColumn(name);
    if (name !== 'day') alignColumn('day');
    publish();
  }

  function valueFromScroll(name) {
    const column = columns[name];
    const list = column.list;
    const center = list.scrollTop + list.clientHeight / 2;
    let best = null;
    let bestDistance = Infinity;
    [...list.children].forEach(option => {
      if (!option.dataset.value) return;
      const middle = option.offsetTop + option.offsetHeight / 2;
      const distance = Math.abs(middle - center);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = option;
      }
    });
    return best ? Number(best.dataset.value) : column.value;
  }

  function settle(name) {
    const column = columns[name];
    if (column.aligning || !listen) return;
    const value = valueFromScroll(name);
    if (value === chosen[name]) {
      markSelected(name);
      return;
    }
    touched = true;
    chosen[name] = value;
    column.value = value;
    markSelected(name);
    if (name !== 'day') {
      rebuildDays();
      alignColumn('day');
    }
    publish();
  }

  function renderColumns() {
    rebuildDays();
    fillColumn('month', DATE_MONTHS.map((monthName, index) => ({ value: index + 1, label: monthName })), chosen.month);
    fillColumn('year', years.map(year => ({ value: year, label: String(year) })), chosen.year);
    ['day', 'month', 'year'].forEach(alignColumn);
    publish();
  }

  ['day', 'month', 'year'].forEach(name => {
    const list = columns[name].list;
    const arm = () => { listen = true; };
    list.addEventListener('pointerdown', arm);
    list.addEventListener('wheel', arm, { passive: true });
    list.addEventListener('scroll', () => {
      if (!listen) return;
      const column = columns[name];
      window.clearTimeout(column.timer);
      column.timer = window.setTimeout(() => settle(name), 120);
    });
    list.addEventListener('scrollend', () => {
      if (columns[name].aligning) {
        columns[name].aligning = false;
        return;
      }
      settle(name);
    });
    list.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      const values = [...list.children].filter(option => option.dataset.value).map(option => Number(option.dataset.value));
      const index = values.indexOf(chosen[name]);
      const next = event.key === 'ArrowDown' ? Math.min(values.length - 1, index + 1) : Math.max(0, index - 1);
      if (values[next] === undefined) return;
      selectValue(name, values[next]);
    });
  });

  input.addEventListener('input', () => {
    if (wheels.contains(document.activeElement)) return;
    const next = parseIso(input.value);
    if (!next) return;
    if (touched && next.year === chosen.year && next.month === chosen.month && next.day === chosen.day) return;
    touched = true;
    chosen = next;
    renderColumns();
  });

  input.addEventListener('invalid', event => {
    event.preventDefault();
    error.hidden = false;
    columns.day.list.setAttribute('aria-invalid', 'true');
    columns.day.list.focus();
  });

  const visibility = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) ['day', 'month', 'year'].forEach(alignColumn);
  });
  visibility.observe(wheels);
  renderColumns();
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
