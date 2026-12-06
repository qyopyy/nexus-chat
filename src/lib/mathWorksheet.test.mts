import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWorksheet } from "./mathWorksheet.ts";

const item = {question:"3x + 5 = 20",answer:"5",steps:["Subtract 5.","Divide by 3."]};
test("supports text answers and normalized worksheet blanks", () => {
  const blank = {x:.1,y:.3,width:.4,height:.1};
  assert.deepEqual(parseWorksheet({items:[{...item,blank},item]}),[{...item,blank},{...item,blank:null}]);
});
test("keeps the answer when the proposed blank lies outside the photo", () => {
  assert.equal(parseWorksheet({items:[{...item,blank:{x:.9,y:.2,width:.3,height:.1}}]})?.[0].blank,null);
  assert.equal(parseWorksheet({items:[{steps:[{}]}]}),null);
  assert.equal(parseWorksheet({items:[]}),null);
});
