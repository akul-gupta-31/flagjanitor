import { default as flagsmith } from '@flagsmith/flagsmith';

export function checkoutLabel() {
  if (flagsmith.hasFeature('checkout_v2')) {
    return 'Pay securely';
  } else {
    return 'Continue to payment';
  }
}

export function invoiceLabel() {
  return flagsmith.hasFeature('invoice_v2') ? 'Download PDF' : 'Request an invoice';
}
