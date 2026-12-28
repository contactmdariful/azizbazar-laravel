import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it, vi } from 'vitest';

// Execute each real submission handler in isolation, without creating paid SMS
// or live orders. A reintroduced OTP gate fails the new-customer assertion.
function submissionHandler(file: string, overrides: Record<string, unknown> = {}) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let handler: ts.ArrowFunction | undefined;
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'onSubmit' && node.initializer && ts.isArrowFunction(node.initializer)) {
      handler = node.initializer;
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  if (!handler) throw new Error(`Missing checkout submission handler: ${file}`);
  const proceedWithOrder = vi.fn().mockResolvedValue(undefined);
  const setShowOtpModal = vi.fn();
  const context = {
    deliveryPending: false, deliveryError: false, shippingZone: 'inside_dhaka',
    isNewCustomer: true, otpVerified: false, coupon: { checking: false },
    setShippingZoneError: vi.fn(), toast: { error: vi.fn() },
    setPendingFormData: vi.fn(), setShowOtpModal, proceedWithOrder,
    ...overrides,
  };
  const javascript = ts.transpile(`const submit = ${handler.getText(source)};`, {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None,
  });
  const submit = new Function(...Object.keys(context), `${javascript}; return submit;`)(...Object.values(context));
  return { submit, proceedWithOrder, setShowOtpModal };
}

describe.each(['src/pages/Checkout.tsx', 'src/components/checkout/CheckoutModal.tsx'])('%s ordering without OTP', (file) => {
  const customer = { name: 'Checkout QA', phone: '01700000000', address: 'Dhaka checkout QA address' };

  it('submits a new customer order without requesting phone OTP', async () => {
    const { submit, proceedWithOrder, setShowOtpModal } = submissionHandler(file);
    await submit(customer);
    expect(proceedWithOrder).toHaveBeenCalledExactlyOnceWith(customer);
    expect(setShowOtpModal).not.toHaveBeenCalled();
  });

  it('still requires a selected delivery area', async () => {
    const { submit, proceedWithOrder } = submissionHandler(file, { shippingZone: null });
    await submit(customer);
    expect(proceedWithOrder).not.toHaveBeenCalled();
  });

  it('still blocks submission while delivery information is unavailable', async () => {
    const { submit, proceedWithOrder } = submissionHandler(file, { deliveryError: true });
    await submit(customer);
    expect(proceedWithOrder).not.toHaveBeenCalled();
  });

  it('waits while a coupon is still being checked', async () => {
    const { submit, proceedWithOrder } = submissionHandler(file, { coupon: { checking: true } });
    await submit(customer);
    expect(proceedWithOrder).not.toHaveBeenCalled();
  });
});
