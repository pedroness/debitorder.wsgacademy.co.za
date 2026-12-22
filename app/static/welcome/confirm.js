document.querySelectorAll('.phone-inputs').forEach(wirePhoneGroup);

const changeForm = document.querySelector('form input[name="change_cell"]')?.form;
if (changeForm) {
  changeForm.addEventListener('submit', () => {
    changeForm.querySelectorAll('.phone-inputs').forEach(group => {
      const select = group.querySelector('select');
      const input = group.querySelector('input[type="tel"]');
      cleanPhoneInput(input, select);
    });
  });
}
