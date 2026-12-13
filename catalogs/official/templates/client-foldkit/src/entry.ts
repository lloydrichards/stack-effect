import { Runtime } from "foldkit";
import "./styles.css";
import { init, Model, Resources, subscriptions, update, view } from "./main";

const program = Runtime.makeApplication({
  Model,
  init,
  update,
  view,
  subscriptions,
  resources: Resources,
  container: document.getElementById("root"),
});

Runtime.run(program);
