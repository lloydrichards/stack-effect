import { Runtime } from "foldkit";
import "./index.css";
import {
  init,
  managedResources,
  Model,
  subscriptions,
  update,
  view,
} from "./main";

const program = Runtime.makeApplication({
  Model,
  init,
  update,
  view,
  subscriptions,
  managedResources,
  container: document.getElementById("root"),
});

Runtime.run(program);
