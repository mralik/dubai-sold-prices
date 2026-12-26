// worker/generated/ is made from the official records, which aren't in Git.
// Without those files (on GitHub, for example) this lets the Worker's types still be checked.
declare module "*.json" {
  const value: any;
  export default value;
}
