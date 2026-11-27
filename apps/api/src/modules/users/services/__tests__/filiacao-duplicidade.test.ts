/**
 * Testes de duplicidade de solicitação de filiação.
 *
 * Executa com: npx ts-node src/modules/users/services/__tests__/filiacao-duplicidade.test.ts
 *
 * Sem dependências externas — usa assert nativo do Node.
 */

import * as assert from "node:assert/strict";

// ---------------------------------------------------------------------------
// Tipos mínimos extraídos do serviço para teste isolado
// ---------------------------------------------------------------------------

interface ExistingRow {
  MATRICULA_ORGAO: string | null;
  CODIGO_EMPRESA: string | null;
  CODIGO_PREDIO: string | null;
  MATRICULA_ORGAOI: string | null;
  CODIGO_EMPRESAI: string | null;
  CODIGO_PREDIOI: string | null;
  ADICIONAR_OUTRA_FILIACAO: number | boolean | null;
}

interface NewVinculos {
  matriculaOrgao: string;
  codigoEmpresa: string;
  codigoPredio: string;
  adicionarOutraFiliacao: boolean;
  matriculaOrgaoI?: string;
  codigoEmpresaI?: string;
  codigoPredioI?: string;
}

// ---------------------------------------------------------------------------
// Lógica de duplicidade extraída do serviço (réplica exata)
// ---------------------------------------------------------------------------

function normalize(v: string | null | undefined): string {
  return (v ?? "").trim().toUpperCase();
}

function isFlagEnabled(v: number | boolean | null | undefined): boolean {
  if (v === true || v === 1) return true;
  return false;
}

function vinculoMatch(
  mat: string, emp: string, pred: string,
  existMat: string, existEmp: string, existPred: string
): boolean {
  if (!mat || !emp || !pred || !existMat || !existEmp || !existPred) {
    return false;
  }
  return mat === existMat && emp === existEmp && pred === existPred;
}

interface DuplicateResult {
  firstVinculoDuplicate: boolean;
  secondVinculoDuplicate: boolean;
  sameRequestDuplicate: boolean;
}

function checkDuplicidade(newPayload: NewVinculos, existingRows: ExistingRow[]): DuplicateResult {
  const newMat1 = normalize(newPayload.matriculaOrgao);
  const newEmp1 = normalize(newPayload.codigoEmpresa);
  const newPred1 = normalize(newPayload.codigoPredio);
  const hasSecond = newPayload.adicionarOutraFiliacao;
  const newMat2 = hasSecond ? normalize(newPayload.matriculaOrgaoI) : "";
  const newEmp2 = hasSecond ? normalize(newPayload.codigoEmpresaI) : "";
  const newPred2 = hasSecond ? normalize(newPayload.codigoPredioI) : "";

  const sameRequestDuplicate = hasSecond &&
    newMat1 === newMat2 && newEmp1 === newEmp2 && newPred1 === newPred2;

  let firstVinculoDuplicate = false;
  let secondVinculoDuplicate = false;

  for (const row of existingRows) {
    const exMat1 = normalize(row.MATRICULA_ORGAO);
    const exEmp1 = normalize(row.CODIGO_EMPRESA);
    const exPred1 = normalize(row.CODIGO_PREDIO);
    const exHasSecond = isFlagEnabled(row.ADICIONAR_OUTRA_FILIACAO);
    const exMat2 = exHasSecond ? normalize(row.MATRICULA_ORGAOI) : "";
    const exEmp2 = exHasSecond ? normalize(row.CODIGO_EMPRESAI) : "";
    const exPred2 = exHasSecond ? normalize(row.CODIGO_PREDIOI) : "";

    if (vinculoMatch(newMat1, newEmp1, newPred1, exMat1, exEmp1, exPred1)) firstVinculoDuplicate = true;
    if (vinculoMatch(newMat1, newEmp1, newPred1, exMat2, exEmp2, exPred2)) firstVinculoDuplicate = true;

    if (hasSecond) {
      if (vinculoMatch(newMat2, newEmp2, newPred2, exMat1, exEmp1, exPred1)) secondVinculoDuplicate = true;
      if (vinculoMatch(newMat2, newEmp2, newPred2, exMat2, exEmp2, exPred2)) secondVinculoDuplicate = true;
    }
  }

  return { firstVinculoDuplicate, secondVinculoDuplicate, sameRequestDuplicate };
}

// ---------------------------------------------------------------------------
// Helpers de teste
// ---------------------------------------------------------------------------

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(`    ${(err as Error).message}`);
  }
}

// ---------------------------------------------------------------------------
// Cenários de teste
// ---------------------------------------------------------------------------

console.log("\n=== Testes de Duplicidade de Filiação ===\n");

test("1. Primeira solicitação de um CPF (sem registros existentes)", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: false },
    []
  );
  assert.equal(result.firstVinculoDuplicate, false);
  assert.equal(result.secondVinculoDuplicate, false);
});

test("2. CPF com vínculo idêntico (mesma matrícula, empresa e prédio)", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, true);
});

test("3. CPF com matrícula diferente", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "99999", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, false);
});

test("4. CPF com ente público diferente", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "12345", codigoEmpresa: "0002", codigoPredio: "001", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, false);
});

test("5. CPF com escola/órgão diferente", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "002", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, false);
});

test("6. Cruzamento: 1º vínculo novo = 2º vínculo anterior", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "55555", codigoEmpresa: "0003", codigoPredio: "010", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: "55555", CODIGO_EMPRESAI: "0003", CODIGO_PREDIOI: "010", ADICIONAR_OUTRA_FILIACAO: 1 }]
  );
  assert.equal(result.firstVinculoDuplicate, true);
});

test("7. Cruzamento: 2º vínculo novo = 1º vínculo anterior", () => {
  const result = checkDuplicidade(
    {
      matriculaOrgao: "99999", codigoEmpresa: "0009", codigoPredio: "099", adicionarOutraFiliacao: true,
      matriculaOrgaoI: "12345", codigoEmpresaI: "0001", codigoPredioI: "001"
    },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, false);
  assert.equal(result.secondVinculoDuplicate, true);
});

test("8. Dois vínculos idênticos na mesma solicitação", () => {
  const result = checkDuplicidade(
    {
      matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: true,
      matriculaOrgaoI: "12345", codigoEmpresaI: "0001", codigoPredioI: "001"
    },
    []
  );
  assert.equal(result.sameRequestDuplicate, true);
});

test("9. Dois vínculos novos e distintos (nenhum existente)", () => {
  const result = checkDuplicidade(
    {
      matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: true,
      matriculaOrgaoI: "55555", codigoEmpresaI: "0003", codigoPredioI: "010"
    },
    []
  );
  assert.equal(result.firstVinculoDuplicate, false);
  assert.equal(result.secondVinculoDuplicate, false);
  assert.equal(result.sameRequestDuplicate, false);
});

test("10. Dois vínculos, sendo um duplicado (1º dup, 2º novo)", () => {
  const result = checkDuplicidade(
    {
      matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: true,
      matriculaOrgaoI: "77777", codigoEmpresaI: "0007", codigoPredioI: "070"
    },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, true);
  assert.equal(result.secondVinculoDuplicate, false);
});

test("11. Vínculo idêntico em registro com STATUS diferente de A (não deve aparecer na lista)", () => {
  // Registros com STATUS != 'A' não são passados para a função — simulamos lista vazia
  const result = checkDuplicidade(
    { matriculaOrgao: "12345", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: false },
    [] // STATUS='F' não é incluído na query
  );
  assert.equal(result.firstVinculoDuplicate, false);
});

test("12. Preservação de registros anteriores (múltiplos registros A existentes)", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "33333", codigoEmpresa: "0005", codigoPredio: "050", adicionarOutraFiliacao: false },
    [
      { MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 },
      { MATRICULA_ORGAO: "55555", CODIGO_EMPRESA: "0003", CODIGO_PREDIO: "010", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }
    ]
  );
  assert.equal(result.firstVinculoDuplicate, false);
  assert.equal(result.secondVinculoDuplicate, false);
});

test("13. Matrículas com zeros à esquerda preservados", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "00123", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "123", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  // "00123" !== "123" — zeros à esquerda são significativos
  assert.equal(result.firstVinculoDuplicate, false);
});

test("14. Campos vazios na chave não geram falso positivo", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: "", codigoEmpresa: "0001", codigoPredio: "001", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  // vinculoMatch returns false when any field is empty
  assert.equal(result.firstVinculoDuplicate, false);
});

test("15. Normalização de espaços e capitalização", () => {
  const result = checkDuplicidade(
    { matriculaOrgao: " 12345 ", codigoEmpresa: " 0001 ", codigoPredio: " 001 ", adicionarOutraFiliacao: false },
    [{ MATRICULA_ORGAO: "12345", CODIGO_EMPRESA: "0001", CODIGO_PREDIO: "001", MATRICULA_ORGAOI: null, CODIGO_EMPRESAI: null, CODIGO_PREDIOI: null, ADICIONAR_OUTRA_FILIACAO: 0 }]
  );
  assert.equal(result.firstVinculoDuplicate, true);
});

// ---------------------------------------------------------------------------
// Resultado
// ---------------------------------------------------------------------------

console.log(`\n--- Resultado: ${passed} passaram, ${failed} falharam ---\n`);
process.exit(failed > 0 ? 1 : 0);
