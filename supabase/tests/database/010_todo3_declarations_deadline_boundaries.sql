begin;

select plan(8);

select is(
  private.resolve_declaration_due_at(
    'this_sunday_2359_jst',
    '2026-08-09 23:58:30+09'::timestamptz
  )::text,
  '2026-08-09 14:59:59.999999+00',
  'Sunday deadline before 23:59 stays on the same Sunday at the end of the minute'
);

select is(
  private.resolve_declaration_due_at(
    'this_sunday_2359_jst',
    '2026-08-09 23:59:30+09'::timestamptz
  )::text,
  '2026-08-16 14:59:59.999999+00',
  'Sunday deadline after 23:59:00 rolls to next Sunday at the end of the minute'
);

select ok(
  private.resolve_declaration_due_at(
    'this_sunday_2359_jst',
    '2026-08-09 23:59:30+09'::timestamptz
  ) > '2026-08-09 23:59:30+09'::timestamptz,
  'Sunday deadline helper always returns a future timestamp'
);

select is(
  private.resolve_declaration_due_at(
    'end_of_month_jst',
    '2026-08-31 23:58:30+09'::timestamptz
  )::text,
  '2026-08-31 14:59:59.999999+00',
  'Month-end deadline before 23:59 stays on the same month end at the end of the minute'
);

select is(
  private.resolve_declaration_due_at(
    'end_of_month_jst',
    '2026-08-31 23:59:30+09'::timestamptz
  )::text,
  '2026-09-30 14:59:59.999999+00',
  'Month-end deadline after 23:59:00 rolls to the next month end at the end of the minute'
);

select ok(
  private.resolve_declaration_due_at(
    'end_of_month_jst',
    '2026-08-31 23:59:30+09'::timestamptz
  ) > '2026-08-31 23:59:30+09'::timestamptz,
  'Month-end deadline helper always returns a future timestamp'
);

select ok(
  private.resolve_declaration_due_at(
    'in_3_days',
    '2026-08-09 23:59:30+09'::timestamptz
  ) > '2026-08-09 23:59:30+09'::timestamptz,
  'in_3_days also returns a future timestamp'
);

select is(
  private.resolve_declaration_due_at(
    'not_a_deadline',
    '2026-08-09 23:59:30+09'::timestamptz
  )::text,
  null,
  'unknown deadline kinds still return null'
);

select * from finish();

rollback;
