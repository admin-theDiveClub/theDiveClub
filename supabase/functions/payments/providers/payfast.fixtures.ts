// PayFast notices for the tests (npm run test:edge). Real notices from PayFast's test system go
// here too, once a test session has had one, the payer's name and email replaced.

// A notice in PayFast's documented fields, with a stand-in payer. Its signature was made apart
// from this code (Python: quote_plus over the pairs in order, empty ones included, then
// &passphrase=stand-in+pass, md5).
export const NOTICE_BASE = 'm_payment_id=11111111-2222-4333-8444-555555555555&pf_payment_id=1089250&payment_status=COMPLETE'
	+ '&item_name=70+credits+-+The+Dive+Club&item_description=&amount_gross=70.00&amount_fee=-1.61&amount_net=68.39'
	+ '&custom_str1=&custom_int1=&name_first=Test&name_last=Payer&email_address=payer%40example.com&merchant_id=10000100';
export const NOTICE = NOTICE_BASE + '&signature=3c41eca932d4bfe8a48d846ce60f7591';
export const NOTICE_PASSPHRASE = 'stand-in pass';
